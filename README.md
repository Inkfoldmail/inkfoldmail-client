# inkfoldmail-client

Web and native clients for inkfoldmail, a zero-access mail server.

**No mail works yet.** There is a frame with the lists of letters, on a pretend server with sample data. The plan is
[docs/plan.md](docs/plan.md). It starts with a summary in plain words.

To look at the frame: `npm run build`, then `python3 -m http.server 8000 --bind 127.0.0.1 -d dist/page`, and open
<http://127.0.0.1:8000/>. It needs Node and Python and installs nothing. `npm test` runs the tests.

- The server: [Inkfoldmail/inkfoldmail](https://github.com/Inkfoldmail/inkfoldmail). It is not finished either.
- The look comes from the prototype in
  [Inkfoldmail/website](https://github.com/Inkfoldmail/website/tree/main/app-prototypes). The prototype is a
  demo with sample data: never type a real password, recovery words or mail into it.
- No licence has been chosen yet for this repository.
