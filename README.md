# IPv4 Subnet Calculator

A small, dependency-free web app that calculates IPv4 subnet details as you type.
Built with plain HTML, CSS and JavaScript — no frameworks, no build step, no backend.

**Live demo:** https://izabellaglovatskaya.github.io/ipv4-subnet-calculator/

Enter an address with a CIDR prefix, for example `192.168.1.10/24`, and get:

- network address and broadcast address
- subnet mask
- first and last usable host, and the number of usable hosts
- binary form of the IP address, mask and network address, with network and host bits highlighted

Also included: a responsive layout for phones and desktops, a light/dark theme toggle
(the choice is remembered), and clear validation messages for invalid input.

## How it handles edge cases

| Input | Behaviour |
|---|---|
| `/31` | Point-to-point link per RFC 3021: 2 usable hosts, no broadcast address |
| `/32` | Single host: 1 usable host, no broadcast address |
| `/0` | The whole IPv4 space: 4,294,967,294 usable hosts |
| `192.168.01.1/24` | Rejected: leading zeros are ambiguous (some tools read them as octal) |
| `256.1.1.1/24`, `/33`, empty input, missing prefix | Rejected with a message that names the problem |
| `  10.0.0.1 / 8 ` | Accepted: spaces around the input and the slash are ignored |

## Run it

Open `index.html` in a browser. That's it — the page works straight from the file system.

To serve it the way GitHub Pages will, start any static server in the project folder, for example:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## Run the tests

The calculation logic in `calc.js` is covered by unit tests that use Node's built-in test runner
(Node.js 18 or newer, nothing to install):

```sh
npm test
```

## Project structure

```
index.html          page markup
style.css           styles, light and dark themes, responsive layout
calc.js             pure calculation and parsing logic (bitwise operations, no DOM)
ui.js               connects the page to calc.js: input handling, rendering, theme
tests/calc.test.js  unit tests for calc.js
```

## Deploy to GitHub Pages

1. Push the repository to GitHub.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`.

The site is published at `https://<your-username>.github.io/<repository-name>/`.
All paths in the page are relative, so it works from that sub-path. The empty `.nojekyll`
file tells GitHub Pages to serve the files as they are, without Jekyll processing.
