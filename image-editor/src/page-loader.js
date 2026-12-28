import { saveSession } from "./state.js";

/**
 * Intercept clicks on internal links to continue the application when new pages are loaded.
 */
export function installPageLoader(publication) {
    document.addEventListener(
        "click",
        async event => {
            const link = event.target.closest("a");
            if (!link)
                return;
            if (!isInternalLink(link, publication))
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

function isInternalLink(link, publication) {
    const attr = link.getAttribute("href");
    if (!attr || attr.startsWith("#"))
        return false;
    const target = link.href.split("#")[0];
    return publication.documents.includes(target);
}

async function getDocument(url) {
    const filePath = decodeURIComponent(url.pathname);
    const html = await window.electronAPI.readFile(filePath);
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
    document.querySelectorAll("picture > source[srcset]").forEach(source => {
        source.setAttribute("data-srcset", source.getAttribute("srcset"));
        source.removeAttribute("srcset");
    });
    // The new page is now displayed. Now recreate the overlay and reinstall the keyboard
    // handler.
    window.dispatchEvent(new Event("image-editor-page-loaded"));
}
