# Changelog

Versions follow [Semantic Versioning](https://semver.org). Before 1.0 the API and the database tables may change between versions.

## 0.1.0 - 2026-12-24

First release.

### Added

- A sample database with 9,474 real DBLP records that builds in seconds, so you can try every page without the full download.
- Scripts that build the full database from `dblp.xml`.
- A rebuilt dashboard with one search box for papers, researchers and venues, and a dark theme.
- Questions about a year or a range of years in the assistant, and trends for one venue, author or year.
- Built-in answers when no language model is set up or its daily limit is reached.
- Tests for the backend, the dashboard build and the README steps, run on GitHub for every change.
- The MIT license, a contributing guide and a security policy.

### Changed

- The project is now called DBLP Explorer.
- Needs Python 3.11 or newer and Node.js 20.19+ or 22.12+. Runs on DuckDB 2, React 19, Vite 8 and TypeScript 7.
- Yearly charts end at the last complete year, and venue growth needs enough earlier papers to mean something.
- Exports are limited to 500 papers, and an abstract is shown only when it belongs to the same paper.

### Removed

- Citations, h-index, institutions, forecasts and external records. DBLP does not contain them, and the earlier values were invented.

### Fixed

- Authors are listed in their published order.
- Links between coauthors were missing from the network.
- Betweenness centrality was twice as high as it should be.
- Titles containing markup were cut short.
- The assistant page stayed empty when no model was available.
- Questions such as "How many papers did VLDB publish?" looked for a person and found nothing.

### Security

- SQL written by the language model is checked before it runs. It can read six DBLP tables and no files.
- Updated packages with known vulnerabilities.
