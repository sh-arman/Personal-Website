# Search engines and shared links

Titles, descriptions, addresses and sharing images of all public pages come from one list, `pagesOf()` in `shared/seo.ts`. The website, its sitemap and the dashboard's **Search and sharing** page all read it. A new kind of page must be added there. `npm run check:site` fails when a page has no unique title or description, or when the sitemap and the pages disagree.

## In the dashboard

- **Search and sharing** shows how each page looks in results and as a shared link, and lists what needs fixing.
- **Website settings** holds the home page's search title and description, the default sharing image and the Google and Bing codes.
- Each publication, project and article has a **Search and sharing** group: title, description, main address, and hiding the page from search engines. Leave them empty to use the automatic texts.
- The photo in **Profile** is the picture that search engines are told is yours.

Papers, projects and articles without a picture get a drawn sharing image with their title. The fonts in `site/fonts/` are only for drawing it.

## Google Search Console

1. Open [Search Console](https://search.google.com/search-console), choose **Add property**, then **URL prefix**, and enter `https://sh-arman.github.io/home/`. The **Domain** type does not work, because github.io is not yours.
2. Choose **HTML tag** and compare its code with the one in **Website settings**. If it differs, paste the new one there, publish, wait two minutes, then choose **Verify**.
3. Under **Sitemaps**, submit `sitemap.xml`. For github.io sites this can say "Couldn't fetch" for a long time. The next step does not depend on it.
4. Paste a page address into the search bar at the top and choose **Request indexing**. Start with the home page, `about/`, `publications/` and your most important papers. Google limits the number per day.
5. Look at **Pages** and **Performance** every few weeks. Performance shows the searches for which the site appeared.

## Bing Webmaster Tools

1. Open [Bing Webmaster Tools](https://www.bing.com/webmasters) and import the site from Search Console. No code is needed for that.
2. To add it by hand instead, choose the meta tag, paste it into **Website settings**, publish, then verify.
3. Submit `https://sh-arman.github.io/home/sitemap.xml` under **Sitemaps**.

## robots.txt

Crawlers read `robots.txt` only at the root of a host, `https://sh-arman.github.io/robots.txt`. This site lives under `/home/`, so its own file is not read, and no file at the root means that everything may be crawled. Pages are therefore kept out of results with a `noindex` tag, never with robots.txt. With your own domain, the file counts without a change.
