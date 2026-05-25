# ReviewBot AI — AI-Powered Code Review Assistant

Built for Agentic AI Hackathon 2025

## What it does
ReviewBot AI is a 3-step agentic AI tool that reviews code like a senior engineer.
It integrates with GitHub, fetches pull requests automatically, detects bugs,
security vulnerabilities, performance issues and code smells, then posts
actionable review comments directly back to GitHub.

## How to run
1. Clone this repo
2. Copy `.env.example` to `.env` and add your API keys
3. Run: python server.py
4. Open: http://localhost:8000

## API Keys needed
- GROQ_KEY — free at console.groq.com
- GITHUB_TOKEN — free at github.com/settings/tokens

## Features
- GitHub PR integration — paste any PR link and it fetches all changed files
- 3-step agentic analysis — understands code, deep scans, generates comments
- Real-time diff viewer — shows exactly what changed in the PR
- Posts review directly to GitHub PR as a comment
- Severity filtering — filter by critical, warning, good
- Issues by category bar chart
- Export review as Markdown
- Animated score meter
- Review history
- 4 built-in code samples with real vulnerabilities

## Tech stack
- Frontend: HTML, CSS, JavaScript
- Backend: Python (http.server)
- AI: Groq API with LLaMA 3.3 70B
- GitHub API for PR fetching and comment posting

## My contributions
- Chose and scoped the problem statement
- Designed the 3-step agentic AI system prompt
- Built the Python backend server with GitHub API integration
- Created all 4 vulnerable code samples
- Designed severity classification system
- Added diff viewer, chart, filter, export and history features
- Tested and verified all features end to end
- Used GitHub Copilot to add automatic PR comment posting feature


