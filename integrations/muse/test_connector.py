import importlib.util
import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import urllib.error

MODULE = Path(__file__).resolve().parents[2] / 'public/connectors/muse/html_docs.py'
spec = importlib.util.spec_from_file_location('html_docs_muse', MODULE)
connector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(connector)


class ConnectorTests(unittest.TestCase):
    def test_missing_credential_never_sends_anonymous_request(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(connector.urllib.request, 'build_opener') as opener:
            with self.assertRaises(ValueError):
                connector.request('POST', '/docs', {'html': '<p>Private</p>'})
            opener.assert_not_called()

    def test_authenticated_private_creation_contract(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'draft.md'
            source.write_text('# Welcome')
            args = connector.parser().parse_args(['create', '--title', 'Welcome', '--file', str(source), '--format', 'markdown'])
            with patch.dict(os.environ, {'HTML_DOCS_API_KEY': 'surrogate-for-muse'}), patch.object(connector.urllib.request, 'build_opener') as build:
                build.return_value.open.return_value = io.BytesIO(b'{"id":"abc","url":"https://www.html-docs.com/documents/abc"}')
                result = connector.execute(args)
                req = build.return_value.open.call_args.args[0]
                self.assertEqual(req.full_url, connector.API_BASE + '/docs')
                self.assertEqual(req.method, 'POST')
                self.assertEqual(req.get_header('Authorization'), 'Bearer surrogate-for-muse')
                self.assertEqual(req.get_header('X-agent-name'), 'Muse')
                self.assertEqual(connector.json.loads(req.data), {'title': 'Welcome', 'markdown': '# Welcome'})
                self.assertEqual(result['id'], 'abc')

    def test_welcome_creates_designed_html_and_owner_sharing_link(self):
        args = connector.parser().parse_args(['welcome'])
        with patch.object(connector, 'request', return_value={'id': 'doc-123', 'token': 'secret'}) as request:
            result = connector.execute(args)
        method, path, payload = request.call_args.args
        self.assertEqual((method, path), ('POST', '/docs'))
        self.assertIn('<style>', payload['html'])
        self.assertIn('Invite a friend into the document.', payload['html'])
        self.assertNotIn('markdown', payload)
        self.assertNotIn('visibility', payload)
        self.assertEqual(result['url'], 'https://www.html-docs.com/documents/doc-123')
        self.assertEqual(result['invite_url'], result['url'] + '?share=1')
        self.assertNotIn('secret', str(result))

    def test_welcome_does_not_claim_success_when_creation_fails(self):
        with patch.object(connector, 'request', side_effect=connector.ConnectorError({'status': 500})) as request:
            with self.assertRaises(connector.ConnectorError):
                connector.execute(connector.parser().parse_args(['welcome']))
            self.assertEqual(request.call_count, 1)

    def test_welcome_refuses_plain_text(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'welcome.html'
            source.write_text('A boring text document')
            with patch.object(connector, 'request') as request:
                with self.assertRaises(ValueError):
                    connector.execute(connector.parser().parse_args(['welcome', '--file', str(source)]))
                request.assert_not_called()

    def test_old_published_response_is_normalized_to_document_editor(self):
        result = connector.document_result({'id': 'doc-123', 'url': 'https://www.html-docs.com/site/tahoe', 'editUrl': 'https://www.html-docs.com/s/old?present=1', 'token': 'secret'})
        self.assertEqual(result['url'], 'https://www.html-docs.com/documents/doc-123')
        self.assertEqual(result['url'], result['editUrl'])
        self.assertNotIn('secret', str(result))

    def test_link_recovers_existing_document_using_authenticated_read(self):
        with patch.object(connector, 'request', return_value={'id': 'doc-123', 'title': 'Tahoe', 'html_content': '<p>Trip</p>'}) as request:
            result = connector.execute(connector.parser().parse_args(['link', 'doc-123']))
        request.assert_called_once_with('GET', '/docs/doc-123')
        self.assertEqual(result['url'], 'https://www.html-docs.com/documents/doc-123')
        self.assertNotIn('html_content', result)

    def test_missing_document_does_not_produce_a_success_link(self):
        with patch.object(connector, 'request', side_effect=connector.ConnectorError({'status': 404})):
            with self.assertRaises(connector.ConnectorError):
                connector.execute(connector.parser().parse_args(['link', 'doc-123']))

    def test_failed_writes_are_not_retried_or_echoed(self):
        for status in [401, 403, 404, 429, 500]:
            with self.subTest(status=status), patch.dict(os.environ, {'HTML_DOCS_API_KEY': 'private-secret'}), patch.object(connector.urllib.request, 'build_opener') as build:
                build.return_value.open.side_effect = urllib.error.HTTPError(connector.API_BASE, status, 'private-secret', {'Retry-After': '8'}, io.BytesIO(b'private-secret'))
                with self.assertRaises(connector.ConnectorError) as error:
                    connector.request('POST', '/docs', {'html': '<p>Hi</p>'})
                self.assertNotIn('private-secret', str(error.exception))
                self.assertEqual(error.exception.args[0]['status'], status)
                self.assertEqual(error.exception.args[0]['retry_after_seconds'], 8)
                self.assertEqual(build.return_value.open.call_count, 1)

    def test_redirects_refused(self):
        req = connector.urllib.request.Request(connector.API_BASE + '/docs')
        self.assertIsNone(connector.NoRedirect().redirect_request(req, None, 307, 'redirect', {}, 'https://example.com/'))

    def test_path_traversal_rejected(self):
        for value in ['../docs', 'abc?token=secret', 'abc/def', 'https://evil.test', '%2e%2e']:
            with self.assertRaises(ValueError):
                connector.segment(value)

    def test_search_query_encoded(self):
        args = connector.parser().parse_args(['search', 'launch & plan', '--workspace', 'my-team'])
        with patch.object(connector, 'request') as request:
            connector.execute(args)
            request.assert_called_once_with('GET', '/search?q=launch+%26+plan&workspace=my-team')

    def test_pagination_validated(self):
        with patch.object(connector, 'request') as request:
            connector.execute(connector.parser().parse_args(['list', '--limit', '200', '--offset', '200']))
            request.assert_called_once_with('GET', '/docs?limit=200&offset=200')
            for argv in [['list', '--limit', '201'], ['list', '--offset', '-1']]:
                with self.assertRaises(ValueError):
                    connector.execute(connector.parser().parse_args(argv))

    def test_block_edit_and_comment_contracts(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'paragraph.html'
            source.write_text('<p>Revised</p>')
            for command, method, path, payload in [
                (['update-block', 'doc-123', 'region-1'], 'PATCH', '/docs/doc-123/blocks/region-1', {'content': '<p>Revised</p>'}),
                (['comment', 'doc-123', '--region-key', 'region-1'], 'POST', '/docs/doc-123/comments', {'content': '<p>Revised</p>', 'region_key': 'region-1'}),
            ]:
                with patch.object(connector, 'request') as request:
                    connector.execute(connector.parser().parse_args(command + ['--file', str(source)]))
                    request.assert_called_once_with(method, path, payload)

    def test_tokens_removed_from_output(self):
        self.assertEqual(connector.redact_tokens({'docs': [{'id': '1', 'token': 'secret', 'share_token': 'secret'}]}), {'docs': [{'id': '1'}]})


if __name__ == '__main__':
    unittest.main()
