#!/usr/bin/env python3
"""Exercise a disposable HTTP/PostgreSQL stack and verify persistence after restart."""
import argparse
import hashlib
from datetime import datetime
import json
from pathlib import Path
import urllib.error
import urllib.parse
import urllib.request

PDF = b'%PDF-1.4\nSynthetic bank statement for integration checks\n%%EOF\n'


class Api:
    def __init__(self, base, role):
        self.base = base.rstrip('/')
        self.token = None
        email, password = ('client@demo.local', 'client-demo') if role == 'client' else ('analyst@demo.local', 'analyst-demo')
        self.token = self.call('/auth/login', {'email': email, 'password': password})['accessToken']

    def call(self, path, body=None, method=None, headers=None, expected=200, raw=False):
        extra = {'Accept': 'application/json'}
        if self.token:
            extra['Authorization'] = 'Bearer ' + self.token
        if body is not None and not isinstance(body, bytes):
            body = json.dumps(body).encode()
            extra['Content-Type'] = 'application/json'
        extra.update(headers or {})
        url = path if path.startswith('http') else self.base + '/api' + path
        req = urllib.request.Request(url, data=body, method=method or ('POST' if body is not None else 'GET'), headers=extra)
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                status, data = response.status, response.read()
        except urllib.error.HTTPError as error:
            status, data = error.code, error.read()
        if status != expected:
            raise AssertionError(f'{method or req.method} {path.split("?")[0]}: expected {expected}, got {status}: {data[:300]!r}')
        return data if raw else json.loads(data) if data else None

    def command(self, app, action, body=None, key=None):
        key = key or self.call('/operations', method='POST')['id']
        return self.call('/applications/' + app['id'] + '/' + action, body, method='POST',
                         headers={'If-Match': str(app['version']), 'Idempotency-Key': key})

    def upload(self, name):
        boundary = 'credit-cabinet-synthetic-check'
        body = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\nContent-Type: application/pdf\r\n\r\n'.encode()
                + PDF + f'\r\n--{boundary}--\r\n'.encode())
        return self.call('/files', body, headers={'Content-Type': 'multipart/form-data; boundary=' + boundary})

    def submit(self, amount=4500000, term=36):
        identity = self.call('/client/application-identity', method='POST')['id']
        company = self.call('/companies/7701234567')
        documents = {'invoice': self.upload('invoice.pdf'), 'statement': self.upload('statement.pdf')}
        form = {'amount': amount, 'term': term, 'purpose': 'Покупка нового оборудования', 'what': 'Печь и тестомес для второго цеха',
                'inn': company['inn'], 'company': company, 'contactName': 'Соколова Анна Викторовна',
                'position': 'Генеральный директор', 'phone': '+7 916 555-23-41', 'revenue': 18000000,
                'expenses': 12600000, 'debt': 800000, 'payments': 45000, 'fromStatement': {}, 'consent': True}
        key = self.call('/operations', method='POST')['id']
        draft = self.call('/applications/' + identity + '/draft', {'product': 'equipment', 'form': form, 'documents': documents, 'step': 5, 'maxStep': 5},
                          method='PUT', headers={'If-Match': '0', 'Idempotency-Key': key})
        app = self.command(draft, 'submit')
        assert app['status'] == 'manual_review', app['status']
        assert app['scoring']['isStub'] is True
        assert app['enrichment']['source'] == 'stub'
        assert all(not attachment['demo'] for attachment in app['documents'].values())
        return app


def snapshot(app):
    # PostgreSQL timestamps have microsecond precision; .NET in-memory DateTime has 100ns ticks.
    def canonical(value):
        if isinstance(value, dict):
            return {key: canonical(item) for key, item in value.items()}
        if isinstance(value, list):
            return [canonical(item) for item in value]
        if isinstance(value, str) and 'T' in value and value.endswith('Z'):
            text = value[:-1]
            if '.' in text:
                whole, fraction = text.split('.', 1)
                text = whole + '.' + fraction[:6].ljust(6, '0')
            return datetime.fromisoformat(text + '+00:00').isoformat(timespec='microseconds')
        return value
    return canonical({key: app.get(key) for key in ['id', 'version', 'status', 'form', 'offer', 'history', 'documents']})


def verify_state(client, state):
    for stored in state['applications']:
        actual = client.call('/applications/' + stored['id'])
        assert snapshot(actual) == stored, 'Application changed after restart: ' + stored['id']
    for identity in state['files']:
        url = client.call('/files/' + identity + '/download-url')['url']
        data = client.call(url, raw=True)
        assert hashlib.sha256(data).hexdigest() == hashlib.sha256(PDF).hexdigest(), 'File bytes changed'
    print('Persistence verified: applications, versions, history and uploaded file bytes')


def run(base, output):
    client, bank = Api(base, 'client'), Api(base, 'bank')
    client.call('/bank/applications', expected=403)
    bank.call('/client/applications', expected=403)
    client.call('/demo/reset', {'emptyClient': True}, expected=403)
    app = client.submit()
    client.call('/files/' + app['documents']['statement']['id'] + '/extract-statement', method='POST', expected=503)
    offered = bank.command(app, 'decision', {'kind': 'counter_offer', 'amount': 3600000, 'term': 48, 'reason': 'dti',
                                           'comment': 'Сумма уменьшена, чтобы снизить долговую нагрузку.'})
    accepted = client.command(offered, 'offer-response', {'response': 'accept'})
    assert accepted['status'] == 'signing'
    sign_key = client.call('/operations', method='POST')['id']
    issued = client.command(accepted, 'sign', key=sign_key)
    replay = client.command(accepted, 'sign', key=sign_key)
    assert issued['status'] == 'issued' and snapshot(issued) == snapshot(replay)
    assert issued['offer']['amount'] == 3600000 and issued['offer']['term'] == 48
    assert len([h for h in issued['history'] if h['to'] == 'issued']) == 1
    print('Counter-offer -> accepted -> signing -> issued; replay preserved version/history')

    # Одобрение на запрошенных условиях допустимо только при долговой нагрузке в пределах порога (35%):
    # 3,5 млн на 60 месяцев — около 30%; исходные 4,5 млн на 36 месяцев дают ~47% и такому одобрению не подлежат.
    app = client.submit(amount=3500000, term=60)
    approved = bank.command(app, 'decision', {'kind': 'approve', 'comment': 'Одобрено на запрошенных клиентом условиях.'})
    assert approved['status'] == 'approved'
    closed = client.command(approved, 'offer-response', {'response': 'decline'})
    assert closed['status'] == 'closed'
    print('Approval -> client declines -> closed')

    app = client.submit()
    request = bank.command(app, 'decision', {'kind': 'request_documents', 'documents': ['lease'], 'comment': 'Нужен договор аренды производственного помещения.'})
    assert request['status'] == 'need_docs'
    uploaded = client.upload('lease.pdf')
    reviewed = client.command(request, 'documents', {'documents': {'lease': uploaded}})
    assert reviewed['id'] == app['id'] and reviewed['status'] == 'manual_review'
    declined = bank.command(reviewed, 'decision', {'kind': 'decline', 'reasons': ['dti'], 'comment': 'Долговая нагрузка превышает демонстрационный порог.'})
    assert declined['status'] == 'declined'
    print('Document request -> actual file upload -> same application -> declined')

    applications = [snapshot(a) for a in [issued, closed, declined]]
    state = {'applications': applications, 'files': sorted({f['id'] for a in applications for f in a['documents'].values()})}
    verify_state(client, state)
    output.write_text(json.dumps(state, ensure_ascii=False, indent=2) + '\n')
    print('Recorded synthetic state:', output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base-url', required=True)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--record', type=Path)
    action.add_argument('--verify-state', type=Path)
    args = parser.parse_args()
    if urllib.parse.urlsplit(args.base_url).hostname not in {'localhost', '127.0.0.1', '::1'}:
        parser.error('Use a disposable local stack; this check creates synthetic applications')
    if args.record:
        run(args.base_url, args.record)
    else:
        verify_state(Api(args.base_url, 'client'), json.loads(args.verify_state.read_text()))


if __name__ == '__main__':
    main()
