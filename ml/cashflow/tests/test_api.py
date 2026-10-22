import http.client
import json
import threading
import unittest
from http.server import ThreadingHTTPServer

from ml_service.demo import demo_payload
from ml_service.server import Handler


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def request(self, method, path, body=None, content_type="application/json"):
        conn = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        conn.request(method, path, body=body, headers={"Content-Type": content_type})
        response = conn.getresponse()
        status, data = response.status, response.read()
        conn.close()
        return status, data

    def test_health_demo_and_assets(self):
        for path in ("/health", "/api/v1/demo", "/", "/openapi.json"):
            with self.subTest(path=path):
                self.assertEqual(self.request("GET", path)[0], 200)

    def test_analyze_and_json_error_contract(self):
        status, body = self.request("POST", "/api/v1/analyze", json.dumps(demo_payload()))
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["status"], "ok")
        for invalid in ("{", '{"opening_balance":NaN}', "[]", '{"opening_balance":false}'):
            status, body = self.request("POST", "/api/v1/analyze", invalid)
            self.assertEqual(status, 422)
            self.assertEqual(json.loads(body)["error"]["code"], "INVALID_INPUT")
        self.assertEqual(self.request("POST", "/api/v1/analyze", "{}", "text/plain")[0], 415)
        self.assertEqual(self.request("GET", "/../ml_service/engine.py")[0], 404)


if __name__ == "__main__":
    unittest.main()
