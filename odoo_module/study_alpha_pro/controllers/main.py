import mimetypes
import os
from odoo import http
from odoo.http import request

try:
    from odoo.http import Stream
except ImportError:
    Stream = None

DIST_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), '..', 'static', 'dist')
)


def _safe_join_dist(subpath):
    clean_rel = subpath.lstrip('/')
    candidate = os.path.abspath(os.path.join(DIST_DIR, clean_rel))
    if candidate == DIST_DIR or candidate.startswith(DIST_DIR + os.sep):
        return candidate
    return None


def _serve_file(file_path, is_sw=False):
    if Stream is not None:
        resp = Stream.from_path(file_path).get_response()
    else:
        mime_type, _ = mimetypes.guess_type(file_path)
        with open(file_path, 'rb') as f:
            data = f.read()
        resp = request.make_response(
            data,
            headers=[('Content-Type', mime_type or 'application/octet-stream')],
        )
    if is_sw:
        resp.headers['Service-Worker-Allowed'] = '/study/'
        resp.headers['Cache-Control'] = 'no-cache'
    return resp


class StudyAlphaProController(http.Controller):
    @http.route('/study', type='http', auth='public', website=False, sitemap=False)
    def study_redirect(self, **kwargs):
        return request.redirect('/study/', code=301)

    @http.route(
        ['/study/', '/study/<path:subpath>'],
        type='http',
        auth='public',
        website=False,
        sitemap=False,
    )
    def serve_study_app(self, subpath=None, **kwargs):
        if subpath:
            candidate = _safe_join_dist(subpath)
            if candidate and os.path.isfile(candidate):
                return _serve_file(candidate, is_sw=(subpath == 'sw.js'))

        index_path = os.path.join(DIST_DIR, 'index.html')
        if os.path.isfile(index_path):
            return _serve_file(index_path)

        return request.not_found()
