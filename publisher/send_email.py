"""Send individual private emails with durable, fail-closed delivery claims."""
import base64
import hashlib
import json
import os
import re
import smtplib
import ssl
import sys
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

STATE_BRANCH = "publisher-state"

class DeliveryUncertain(RuntimeError):
    pass

def api(method, path, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = Request("https://api.github.com/repos/" + os.environ["GITHUB_REPOSITORY"] + path,
                  data=data, method=method, headers={
                      "Authorization": "Bearer " + os.environ["GITHUB_TOKEN"],
                      "Accept": "application/vnd.github+json",
                      "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json"})
    with urlopen(req, timeout=30) as r:
        return json.load(r)

def save(path, value, sha=None):
    payload = {"branch": STATE_BRANCH, "message": "publisher: delivery state",
               "content": base64.b64encode(json.dumps(value).encode()).decode()}
    if sha:
        payload["sha"] = sha
    return api("PUT", "/contents/" + path, payload)["content"]["sha"]

def now():
    return datetime.now(timezone.utc).isoformat()

def claim(key, recipient):
    digest = hashlib.sha256(recipient.lower().encode()).hexdigest()
    if not re.fullmatch(r"(?:daily-\d{4}-\d{2}-\d{2}|weekly-\d{4}-W\d{2}|monthly-\d{4}-\d{2}|yearly-\d{4})", key):
        raise ValueError("invalid message key")
    path = "deliveries/" + key + "/" + digest + ".json"
    state = {"key": key, "recipient_sha256": digest, "status": "claimed", "at": now(),
             "run": os.environ.get("GITHUB_RUN_ID", "")}
    try:
        sha = save(path, state)
    except HTTPError as e:
        if e.code not in (409, 422):
            raise
        current = api("GET", "/contents/" + path + "?ref=" + STATE_BRANCH)
        old = json.loads(base64.b64decode(current["content"]))
        if old.get("status") == "sent":
            return None
        raise DeliveryUncertain("delivery already claimed or uncertain; review before retry")
    return path, sha, state

def main():
    if os.environ.get("EMAIL_ENABLED") != "true":
        print("Email disabled; no SMTP connection.")
        return
    user = os.environ["SMTP_USERNAME"].strip()
    pwd = os.environ["SMTP_PASSWORD"]
    recipients = list(dict.fromkeys(x.strip().lower() for x in os.environ["EMAIL_RECIPIENTS"].split(",") if x.strip()))
    addr = re.compile(r"[A-Za-z0-9.!#$%&'*+/=?^_{}|~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
    if not addr.fullmatch(user) or not pwd or not recipients or not all(addr.fullmatch(x) for x in recipients):
        raise ValueError("email configuration invalid")
    if not {"gmail.com", "163.com"}.issubset({x.split("@")[1] for x in recipients}):
        raise ValueError("configure both Gmail and 163 recipients")
    messages = json.loads(Path("publisher-build/mail/messages.json").read_text(encoding="utf-8"))
    if not messages:
        print("No ready messages; missing upstream or no due report.")
        return
    api("GET", "/git/ref/heads/" + STATE_BRANCH)
    sent = skipped = failed = 0
    for m in messages:
        for recipient in recipients:
            try:
                result = deliver(m, recipient, user, pwd)
                if result == "sent":
                    sent += 1
                else:
                    skipped += 1
            except Exception as exc:
                failed += 1
                # Continue with other recipients; never log addresses or responses.
                print("Delivery needs retry or review:", type(exc).__name__, file=sys.stderr)
    print(f"SMTP accepted {sent}; already sent {skipped}; needs attention {failed}. Delivery to inbox is not guaranteed.")
    if failed:
        raise RuntimeError("one or more deliveries need attention")

def deliver(m, recipient, user, pwd):
    msg = EmailMessage()
    msg["Subject"] = m["subject"]
    msg["From"] = user
    msg["To"] = recipient
    msg["Message-ID"] = "<" + hashlib.sha256((m["key"] + "|" + recipient).encode()).hexdigest() + "@power-market-intelligence>"
    msg.set_content(m["text"])
    msg.add_alternative(m["html"], subtype="html")
    # Connect and authenticate first; failures before a claim may be retried safely.
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=30, context=ssl.create_default_context()) as smtp:
        smtp.login(user, pwd)
        item = claim(m["key"], recipient)
        if item is None:
            return "skipped"
        path, sha, state = item
        try:
            rejected = smtp.send_message(msg)
            if rejected:
                raise RuntimeError("SMTP rejected recipient")
        except Exception:
            # Acceptance can be ambiguous. Never automatically resend a claimed delivery.
            state.update(status="uncertain", updated_at=now())
            save(path, state, sha)
            raise DeliveryUncertain("SMTP outcome requires manual review")
        state.update(status="sent", updated_at=now())
        save(path, state, sha)
        return "sent"

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("Email operation failed:", type(exc).__name__, file=sys.stderr)
        sys.exit(1)
