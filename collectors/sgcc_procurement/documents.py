"""Extract structured procurement facts from official public notice attachments."""
from copy import copy
from hashlib import sha256
from io import BytesIO
from itertools import islice
from pathlib import PurePosixPath
import re
import struct
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile

from bs4 import BeautifulSoup
from openpyxl import load_workbook

ZIP_LIMIT = 80_000_000
LOT = re.compile(r"[A-Z0-9]+(?:[-－][A-Z0-9]+){1,}", re.I)
BATCH = re.compile(r"(?:招标编号|采购编号|采购项目编号|项目编号|招标采购编号)\s*[：:：]?\s*([A-Z0-9][-A-Z0-9_]{5,})", re.I)
HEADERS = {"分标编号", "分标名称", "分包编号", "包名称", "包号", "包编号", "标包编号", "标包名称",
           "项目单位", "需求单位", "项目名称", "物资名称", "货物名称", "物资描述", "单位", "数量",
           "中标人", "成交人", "中标状态", "物资小类", "物资品类", "包数量"}


def clean(value):
    return "" if value is None else re.sub(r"\s+", " ", str(value)).strip()


def hash_bytes(data):
    return sha256(data).hexdigest()


def batch_numbers(text):
    return sorted({m.upper() for m in BATCH.findall(text)})


def unique_dicts(items):
    seen = set()
    for value in items:
        identity = tuple(sorted(value.items()))
        if identity not in seen:
            seen.add(identity)
            yield value


def header_name(value):
    return re.sub(r"\s+", "", clean(value)).replace("(", "（").replace(")", "）")


def relevant_header(name):
    return name in HEADERS or any(word in name for word in ("金额", "限价", "报价", "保证金", "预算"))


def rows_as_records(rows):
    header = []
    for source_row in rows:
        cells = [clean(v) for v in source_row]
        labels = [header_name(v) for v in cells]
        if ("分标编号" in labels or "分标名称" in labels) and len(set(labels) & HEADERS) >= 2:
            header = labels
            continue
        if not header or not any(cells):
            continue
        record = {column: value for column, value in zip(header, cells) if value and relevant_header(column)}
        if any(record.get(k) for k in ("分标编号", "分标名称", "分包编号", "包名称", "包号")):
            yield record


def table_grid(table):
    """Yield cells with row and column spans expanded."""
    spans = {}
    for y, row in enumerate(table.find_all("tr")):
        x = 0
        for cell in row.find_all(["th", "td"], recursive=False):
            while (y, x) in spans:
                x += 1
            width = min(int(cell.get("colspan", 1)), 100)
            height = min(int(cell.get("rowspan", 1)), 200)
            for dy in range(height):
                for dx in range(width):
                    spans[y + dy, x + dx] = clean(cell.get_text("", strip=True))
            x += width
        columns = [col for line, col in spans if line == y]
        if columns:
            yield [spans.pop((y, col), "") for col in range(max(columns) + 1)]


def html_records(html):
    soup = BeautifulSoup(html, "html.parser")
    for element in soup.find_all(["style", "script"]):
        element.decompose()
    rows = [row for table in soup.find_all("table") for row in rows_as_records(table_grid(table))]
    return clean(soup.get_text(" ", strip=True)), list(unique_dicts(rows))


def zip_members(data):
    """Some ECP archives encode central names in GBK and local names in UTF-8."""
    with ZipFile(BytesIO(data)) as archive:
        entries = archive.infolist()
        if len(entries) > 120 or sum(info.file_size for info in entries) > ZIP_LIMIT:
            raise ValueError("附件解压体积或文件数超过上限")
        for info in entries:
            if info.is_dir():
                continue
            local = info.header_offset
            if data[local:local + 4] != b"PK\x03\x04":
                raise BadZipFile("无效的附件文件头")
            length = struct.unpack_from("<H", data, local + 26)[0]
            flags = struct.unpack_from("<H", data, local + 6)[0]
            raw_local = data[local + 30:local + 30 + length]
            local_name = raw_local.decode("utf8" if flags & 0x800 else "cp437")
            name = info.filename
            member = info
            if local_name != info.orig_filename:
                if info.flag_bits & 0x800 or not flags & 0x800:
                    raise BadZipFile("附件文件名不一致")
                name = info.orig_filename.encode("cp437").decode("gb18030")
                if name != local_name:
                    raise BadZipFile("附件文件名不一致")
                member = copy(info)
                member.orig_filename = local_name
            elif not info.flag_bits & 0x800 and not name.isascii():
                name = name.encode("cp437").decode("gb18030", errors="replace")
            name = PurePosixPath(name.replace("\\", "/")).name
            yield name, archive.read(member)


def docx_records(data):
    with ZipFile(BytesIO(data)) as document:
        entry = document.getinfo("word/document.xml")
        if entry.file_size > 12_000_000:
            raise ValueError("公告正文超过大小上限")
        root = ElementTree.fromstring(document.read(entry))
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    paragraphs = ["".join(t.text or "" for t in node.iter(ns + "t")) for node in root.iter(ns + "p")]
    return clean(" ".join(paragraphs))


def excel_records(data):
    with ZipFile(BytesIO(data)) as archive:
        if sum(item.file_size for item in archive.infolist()) > ZIP_LIMIT:
            raise ValueError("工作簿解压体积超过上限")
    workbook = load_workbook(BytesIO(data), read_only=True, data_only=True, keep_links=False)
    try:
        for sheet in workbook:
            sheet.reset_dimensions()
            cells = list(islice(sheet.iter_rows(max_col=100, values_only=True), 100_001))
            if len(cells) > 100_000:
                raise ValueError("货物清单超过工作表行数上限")
            rows = list(rows_as_records(cells))
            yield sheet.title, rows
    finally:
        workbook.close()


def parse_attachment(name, data):
    members = zip_members(data) if name.lower().endswith(".zip") else [(name, data)]
    evidence, demand, amounts, body_parts = [], [], [], []
    for member, content in members:
        kind = PurePosixPath(member).suffix.lower()
        item = {"file": member, "bytes": len(content), "sha256": hash_bytes(content)}
        evidence.append(item)
        if kind == ".xlsx":
            for sheet, rows in excel_records(content):
                if not rows:
                    continue
                item.setdefault("sheets", []).append({"name": sheet, "rows": len(rows)})
                for r in rows:
                    entry = {**r, "source_file": member, "sheet": sheet}
                    if set(r) & {"项目单位", "需求单位", "项目名称", "物资名称", "货物名称"}:
                        demand.append(entry)
                    if any(re.search("金额|限价|报价|保证金|预算", k) for k in r):
                        amounts.append(entry)
            item["status"] = "parsed" if item.get("sheets") else "unrecognized_sheet_layout"
        elif kind == ".docx":
            body_parts.append(docx_records(content))
            item["status"] = "parsed" if body_parts[-1] else "empty_body"
        else:
            item["status"] = "unsupported_format"
    return evidence, demand, amounts, clean(" ".join(body_parts))
