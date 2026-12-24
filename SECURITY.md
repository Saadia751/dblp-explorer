# Security

Please do not open a public issue for a security problem. Use [Report a vulnerability](https://github.com/aliomar139/dblp-explorer/security/advisories/new) on the Security tab, which only the maintainer can read. Include the steps to reproduce it.

Fixes go into the `main` branch. There are no older supported versions.

The parts that matter most are the check on SQL written by the language model (`execute_safe_sql` in `backend/app/services/agentic_rag.py`) and the file exports. The API has no accounts or rate limits and is meant to run on your own computer, so missing logins are a known limit, not a vulnerability.
