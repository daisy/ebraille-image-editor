import { saveSession } from "./state.js";
import { discoverPublication } from "./publication.js";

/**
 * Intercept clicks on internal links to continue the application when new pages are loaded.
 */
export function installPageLoader() {
    document.addEventListener(
        "click",
        async event => {
            const link = event.target.closest("a");
            if (!link)
                return;
            if (!isInternalLink(link))
                return;
            event.preventDefault();
            // openPage() will change link.href, so store URL to variable
            const url = new URL(link.href);
            await openPage(url);
            saveSession({
                currentImage: null,
                currentDocument: url.href
            });
        }
    );
}

function isInternalLink(link) {
    return link.href.endsWith(".html");
}

const pages = {
    "chapter1.html": `<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="UTF-8">
        <title>Chapter 1</title>
    </head>
    <body>
        <h1>Chapter 1</h1>
        <p>
            Some introductory text.
        </p>
        <figure>
            <img src="images/image1.png" alt="Example image one" width="200">
            <figcaption>
                Figure 1
            </figcaption>
        </figure>
        <figure>
            <img src="images/image2.png" alt="Example image two" width="200">
            <figcaption>
                Figure 2
            </figcaption>
        </figure>
    </body>
</html>`,
    "chapter2.html": `<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="UTF-8">
        <title>Chapter 2</title>
    </head>
    <body>
        <h1>Chapter 2</h1>
        <p>
            More content.
        </p>
        <figure>
            <img src="images/image3.png" alt="Example image three" width="200">
            <figcaption>
                Figure 3
            </figcaption>
        </figure>
    </body>
</html>`,
    // note that the <script> elements has been omitted
    "../index.html": `<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="UTF-8">
        <title>Example EPUB Navigation</title>
    </head>
    <body>
        <h1>Example Publication</h1>
        <nav>
            <h2>Contents</h2>
            <ol>
                <li>
                    <a href="ebraille/chapter1.html">
                        Chapter 1
                    </a>
                </li>
                <li>
                    <a href="ebraille/chapter2.html">
                        Chapter 2
                    </a>
                </li>
            </ol>
        </nav>
    </body>
</html>`
};

async function getDocument(url) {
    const publication = await discoverPublication();
    const html = pages[publication.getRelativizePath(url)];
    if (!html)
        throw new Error(`Failed to load: ${url}`);
    return new DOMParser().parseFromString(html, "text/html");
}

/**
 * Load and display the page at the given URL or Location
 */
export async function openPage(url) {
    const newDocument = await getDocument(url);
    // Make relative URLs (images, links, CSS, etc.) resolve relative to the
    // currently displayed page rather than index.html.
    let base = document.head.querySelector("base");
    if (!base) {
        base = document.createElement("base");
        document.head.prepend(base);
    }
    base.href = url.href;
    document.body.replaceChildren(...newDocument.body.childNodes);
    // The new page is now displayed. Now recreate the overlay and reinstall the keyboard
    // handler.
    window.dispatchEvent(new Event("image-editor-page-loaded"));
}
