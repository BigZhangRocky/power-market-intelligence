import base64
import json
import unittest
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError

import send_email as sender

MESSAGE = {"key": "daily-2026-12-10", "subject": "Test digest", "text": "test", "html": "<p>test</p>"}
RECIPIENT = "recipient@example.com"
USER = "sender@example.com"

class DeliveryTests(unittest.TestCase):
    @patch("send_email.save")
    @patch("send_email.claim")
    @patch("send_email.smtplib.SMTP_SSL")
    def test_claim_before_send_then_save_sent(self, factory, claim, save):
        smtp = factory.return_value.__enter__.return_value
        smtp.send_message.return_value = {}
        trace = []
        claim.side_effect = lambda *_: (trace.append("claim") or ("deliveries/example.json", "sha", {"status": "claimed"}))
        smtp.send_message.side_effect = lambda *_: (trace.append("send") or {})
        save.side_effect = lambda *args: trace.append(args[1]["status"])
        self.assertEqual(sender.deliver(MESSAGE, RECIPIENT, USER, "fake"), "sent")
        self.assertEqual(trace, ["claim", "send", "sent"])
        smtp.login.assert_called_once_with(USER, "fake")

    @patch("send_email.claim", return_value=None)
    @patch("send_email.smtplib.SMTP_SSL")
    def test_already_sent_skips_smtp_send(self, factory, claim):
        smtp = factory.return_value.__enter__.return_value
        self.assertEqual(sender.deliver(MESSAGE, RECIPIENT, USER, "fake"), "skipped")
        smtp.send_message.assert_not_called()

    @patch("send_email.claim", side_effect=sender.DeliveryUncertain("review"))
    @patch("send_email.smtplib.SMTP_SSL")
    def test_unresolved_claim_never_resends(self, factory, claim):
        smtp = factory.return_value.__enter__.return_value
        with self.assertRaises(sender.DeliveryUncertain):
            sender.deliver(MESSAGE, RECIPIENT, USER, "fake")
        smtp.send_message.assert_not_called()

    @patch("send_email.save")
    @patch("send_email.claim", return_value=("deliveries/example.json", "sha", {"status": "claimed"}))
    @patch("send_email.smtplib.SMTP_SSL")
    def test_ambiguous_smtp_outcome_records_uncertain(self, factory, claim, save):
        smtp = factory.return_value.__enter__.return_value
        smtp.send_message.side_effect = TimeoutError()
        with self.assertRaises(sender.DeliveryUncertain):
            sender.deliver(MESSAGE, RECIPIENT, USER, "fake")
        self.assertEqual(save.call_args.args[1]["status"], "uncertain")

    @patch("send_email.claim")
    @patch("send_email.smtplib.SMTP_SSL")
    def test_login_failure_has_no_claim(self, factory, claim):
        factory.return_value.__enter__.return_value.login.side_effect = OSError()
        with self.assertRaises(OSError):
            sender.deliver(MESSAGE, RECIPIENT, USER, "fake")
        claim.assert_not_called()

    @patch("send_email.api")
    @patch("send_email.save")
    def test_durable_claim_collision_sent(self, save, api):
        save.side_effect = HTTPError("https://example.com", 422, "conflict", None, None)
        api.return_value = {"content": base64.b64encode(json.dumps({"status":"sent"}).encode()).decode()}
        self.assertIsNone(sender.claim(MESSAGE["key"], RECIPIENT))

    @patch("send_email.api")
    @patch("send_email.save")
    def test_durable_claim_collision_uncertain(self, save, api):
        save.side_effect = HTTPError("https://example.com", 422, "conflict", None, None)
        api.return_value = {"content": base64.b64encode(json.dumps({"status":"uncertain"}).encode()).decode()}
        with self.assertRaises(sender.DeliveryUncertain):
            sender.claim(MESSAGE["key"], RECIPIENT)

if __name__ == "__main__":
    unittest.main()
