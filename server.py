from http.server import HTTPServer, BaseHTTPRequestHandler
import json, os, urllib.request, urllib.error, mimetypes, re

def load_env():
    try:
        with open('.env') as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    key, val = line.split('=', 1)
                    val = val.strip()
                    if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
                        val = val[1:-1]
                    os.environ[key.strip()] = val
    except FileNotFoundError:
        pass

load_env()

GROQ_KEY     = os.environ.get("GROQ_KEY", "")
GITHUB_TOKEN = os.environ.get("GITHUB_TOKEN", "")

class Handler(BaseHTTPRequestHandler):

    def do_GET(self):
        path = self.path.strip('/')
        filepath = {
            '':'index.html','index.html':'index.html',
            'style.css':'style.css','app.js':'app.js'
        }.get(path)
        if not filepath:
            self.send_response(404); self.end_headers(); return
        try:
            with open(filepath,'rb') as f: content = f.read()
            mime = mimetypes.guess_type(filepath)[0] or 'text/plain'
            self.send_response(200)
            self.send_header('Content-Type', mime)
            self.end_headers()
            self.wfile.write(content)
        except:
            self.send_response(404); self.end_headers()

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body   = json.loads(self.rfile.read(length) if length else b"{}")
        if   self.path == '/fetch':      self.handle_fetch(body)
        elif self.path == '/fetch-pr':   self.handle_pr(body)
        elif self.path == '/post-review': self.handle_post_review(body)
        else:                            self.handle_ai(body)

    def handle_ai(self, body):
        if not GROQ_KEY:
            self.respond(400, json.dumps({"error":"Missing GROQ_KEY environment variable"}).encode())
            return
        system  = body.get("system","" )
        message = body.get("messages",[{}])[0].get("content","" )
        groq_body = json.dumps({
            "model": "llama-3.3-70b-versatile",
            "messages": [
                {"role":"system","content":system},
                {"role":"user","content":message}
            ],
            "max_tokens": 2000, "temperature": 0.3
        }).encode()
        req = urllib.request.Request(
            "https://api.groq.com/openai/v1/chat/completions",
            data=groq_body,
            headers={
                "Content-Type":"application/json",
                "Authorization":f"Bearer {GROQ_KEY}",
                "User-Agent":"Mozilla/5.0"
            }, method="POST"
        )
        try:
            with urllib.request.urlopen(req) as resp:
                data = json.loads(resp.read())
            text = data["choices"][0]["message"]["content"]
            self.respond(200, json.dumps({"content":[{"type":"text","text":text}]}).encode())
        except urllib.error.HTTPError as e:
            self.respond(e.code, e.read())

    def handle_fetch(self, body):
        url = body.get("url","").strip()
        try:
            if "github.com" in url and "/blob/" in url:
                url = url.replace("github.com","raw.githubusercontent.com").replace("/blob/","/")
            if not url.startswith("http"): raise Exception("Invalid URL")
            req = urllib.request.Request(url, headers={
                "User-Agent":"Mozilla/5.0",
                "Authorization":f"token {GITHUB_TOKEN}"
            })
            with urllib.request.urlopen(req, timeout=10) as resp:
                content = resp.read().decode('utf-8', errors='replace')
            lang = self.detect_lang(url)
            self.respond(200, json.dumps({
                "content":content,"lang":lang,
                "lines":len(content.splitlines())
            }).encode())
        except Exception as e:
            self.respond(400, json.dumps({"error":str(e)}).encode())

    def handle_pr(self, body):
        url = body.get("url","").strip()
        try:
            match = re.search(r'github\.com/([^/]+)/([^/]+)/pull/(\d+)', url)
            if not match: raise Exception("Invalid PR URL. Use: github.com/owner/repo/pull/number")
            owner, repo, pr_num = match.group(1), match.group(2), match.group(3)
            headers = {
                "User-Agent":"Mozilla/5.0",
                "Authorization":f"token {GITHUB_TOKEN}",
                "Accept":"application/vnd.github.v3+json"
            }
            with urllib.request.urlopen(
                urllib.request.Request(f"https://api.github.com/repos/{owner}/{repo}/pulls/{pr_num}", headers=headers),
                timeout=10
            ) as r: pr = json.loads(r.read())

            with urllib.request.urlopen(
                urllib.request.Request(f"https://api.github.com/repos/{owner}/{repo}/pulls/{pr_num}/files", headers=headers),
                timeout=10
            ) as r: files = json.loads(r.read())

            changed = []
            for f in files[:5]:
                changed.append({
                    "filename":  f.get("filename",""),
                    "status":    f.get("status",""),
                    "additions": f.get("additions",0),
                    "deletions": f.get("deletions",0),
                    "diff":      f.get("patch","Binary file or no diff available"),
                    "lang":      self.detect_lang(f.get("filename",""))
                })

            self.respond(200, json.dumps({
                "title":       pr.get("title","Pull Request"),
                "author":      pr.get("user",{}).get("login","unknown"),
                "base":        pr.get("base",{}).get("ref","main"),
                "head":        pr.get("head",{}).get("ref","feature"),
                "body":        (pr.get("body","") or "")[:300],
                "files":       changed,
                "total_files": len(files)
            }).encode())
        except Exception as e:
            self.respond(400, json.dumps({"error":str(e)}).encode())

    def handle_post_review(self, body):
        url = body.get("url","").strip()
        review = body.get("review", {})
        try:
            if not GITHUB_TOKEN:
                raise Exception("Missing GITHUB_TOKEN environment variable")
            match = re.search(r'github\.com/([^/]+)/([^/]+)/pull/(\d+)', url)
            if not match:
                raise Exception("Invalid PR URL. Use: github.com/owner/repo/pull/number")
            owner, repo, pr_num = match.group(1), match.group(2), match.group(3)
            comment_text = self.build_review_comment(review)
            req = urllib.request.Request(
                f"https://api.github.com/repos/{owner}/{repo}/issues/{pr_num}/comments",
                data=json.dumps({"body": comment_text}).encode(),
                headers={
                    "Content-Type":"application/json",
                    "Authorization":f"token {GITHUB_TOKEN}",
                    "User-Agent":"Mozilla/5.0",
                    "Accept":"application/vnd.github.v3+json"
                }, method="POST"
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read())
            self.respond(200, json.dumps({"comment_url": data.get("html_url","")}).encode())
        except Exception as e:
            self.respond(400, json.dumps({"error":str(e)}).encode())

    def build_review_comment(self, review):
        lines = [
            "Automated review generated by ReviewBot AI.",
            "",
            f"Overall score: {review.get('overall_score','N/A')}/100",
            f"Verdict: {review.get('verdict','N/A')}",
            "",
            "Summary:",
            review.get('overall_summary','No summary available.'),
            "",
            "Comments:",
        ]
        for idx, c in enumerate(review.get('comments', [])[:10], 1):
            lines.append(f"{idx}. {c.get('title','Untitled')} ({c.get('severity','info')}, {c.get('type','')})")
            if c.get('line_hint'):
                lines.append(f"   Location: {c['line_hint']}")
            if c.get('description'):
                lines.append(f"   {c['description']}")
            if c.get('fix_code'):
                fix_code = c['fix_code'].replace('\n', '\n   ')
                lines.append(f"   Fix:\n   {fix_code}")
            lines.append("")
        return "\n".join(lines)

    def detect_lang(self, url):
        if   url.endswith('.py'):              return "Python"
        elif url.endswith(('.js','.jsx')):     return "JavaScript"
        elif url.endswith(('.ts','.tsx')):     return "TypeScript"
        elif url.endswith('.java'):            return "Java"
        elif url.endswith('.go'):              return "Go"
        elif url.endswith('.sql'):             return "SQL"
        elif url.endswith('.rb'):              return "Ruby"
        elif url.endswith(('.cpp','.cc','.c')): return "C++"
        elif url.endswith('.rs'):              return "Rust"
        else:                                  return "Code"

    def respond(self, code, data):
        self.send_response(code)
        self.send_header("Content-Type","application/json")
        self.send_header("Access-Control-Allow-Origin","*")
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin","*")
        self.send_header("Access-Control-Allow-Methods","POST, GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers","Content-Type, Authorization")
        self.end_headers()

    def log_message(self, format, *args):
        print(f"  {args[0]} {args[1]}")

print("Server running at http://localhost:8000")
HTTPServer(("", 8000), Handler).serve_forever()