export function getPublicationURL() {
    return window.location.href; // window.location still points to the original page: index.html
}

export function getPublicationRoot() {
    return decodeURIComponent(new URL("./", getPublicationURL()).pathname);
}

import { getImageInfo } from "./state.js";

let cachedPublication;

export async function incompleteImages(publication) {
    const noAction = [];
    const noTactile = [];
    for (const image of publication.images) {
        const info = await getImageInfo(image);
        if (info.tactileSource || info.nonTactile)
            continue;
        if (info.altText)
            noTactile.push(image);
        else
            noAction.push(image);
    }
    return { noAction, noTactile };
}

/**
 * Discover the publication by reading <link rel="publication"> from the navigation
 * document, then parsing the OPF to get the spine and scanning each spine document
 * for images.
 */
export async function discoverPublication() {
    // compute only once because the EPUB is expected to not be changed
    if (!cachedPublication) {
        const pubLink = document.querySelector('link[rel="publication"]');
        if (!pubLink)
            throw new Error('No <link rel="publication"> found');
        const opfURL = new URL(pubLink.getAttribute('href'), getPublicationURL());
        const opfPath = decodeURIComponent(opfURL.pathname);
        const opfDir = opfPath.substring(0, opfPath.lastIndexOf('/') + 1);
        const opfXml = await window.electronAPI.readFile(opfPath);
        const opfDoc = new DOMParser().parseFromString(opfXml, 'application/xml');
        const OPF_NS = 'http://www.idpf.org/2007/opf';
        const DC_NS = 'http://purl.org/dc/elements/1.1/';
        const titleEls = opfDoc.getElementsByTagNameNS(DC_NS, 'title');
        const title = titleEls.length > 0 ? titleEls[0].textContent : 'Publication';
        const manifest = {};
        for (const item of opfDoc.getElementsByTagNameNS(OPF_NS, 'item')) {
            manifest[item.getAttribute('id')] = {
                href: item.getAttribute('href'),
                mediaType: item.getAttribute('media-type')
            };
        }
        const spineItems = [];
        for (const itemref of opfDoc.getElementsByTagNameNS(OPF_NS, 'itemref')) {
            const id = itemref.getAttribute('idref');
            const item = manifest[id];
            if (item) {
                const docPath = window.electronAPI.pathJoin(opfDir, item.href);
                const html = await window.electronAPI.readFile(docPath);
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const imageCount = doc.querySelectorAll('img').length;
                spineItems.push({
                    href: item.href,
                    images: imageCount
                });
            }
        }
        cachedPublication = new PublicationModel(opfURL, { title, spine: spineItems });
    }
    return cachedPublication;
}

class PublicationModel {

    constructor(opfLocation, opfData) {
        this.opfLocation = opfLocation;
        this.title = opfData.title || "Publication";
        this.documents = [];
        this.images = [];
        let i = 0;
        for (const document of opfData.spine) {
            const documentURL = new URL(document.href, opfLocation).href;
            this.documents.push(documentURL);
            for (let j = 0; j < document.images; j++) {
                this.images.push({
                    document: documentURL,
                    index: j,
                    globalIndex: i++
                });
            }
        }
        this.imageCount = i;
    }

    /**
     * Relativize URL (or Location) against package document
     */
    getRelativizePath(url) {
        const from = new URL("./", this.opfLocation).pathname.split("/").filter(Boolean);
        const to = url.pathname.split("/").filter(Boolean);
        let common = 0;
        while (common < from.length &&
               common < to.length &&
               from[common] === to[common])
            common++;
        const result = [];
        for (let i = common; i < from.length; i++)
            result.push("..");
        result.push(...to.slice(common));
        return result.join("/");
    }

    getFirstImage() {
        return this.images[0];
    }

    getLastImage() {
        return this.images[this.images.length - 1];
    }

    getNextImage(fromImage) {
        const position = this.images.findIndex(image => sameImage(image, fromImage));
        if (position === -1)
            return undefined;
        return this.images[position + 1];
    }

    getPreviousImage(fromImage) {
        const position = this.images.findIndex(image => sameImage(image, fromImage));
        if (position === -1)
            return undefined;
        return this.images[position - 1];
    }

    getNextDocument(fromDocument) {
        const position = this.documents.indexOf(fromDocument);
        if (position === -1)
            return undefined;
        return this.documents[position + 1];
    }

    getPreviousDocument(fromDocument) {
        const position = this.documents.indexOf(fromDocument);
        if (position === -1)
            return undefined;
        return this.documents[position - 1];
    }

    getNextImageFromStartOfDocument(document) {
        while (document) {
            const image = this.images.find(image => image.document === document)
            if (image)
                return image;
            document = this.getNextDocument(document);
        }
        return null;
    }

    getPreviousImageFromStartOfDocument(document) {
        if (document) {
            document = this.getPreviousDocument(document);
            while (document) {
                const image = this.images.findLast(image => image.document === document)
                if (image)
                    return image;
                document = this.getPreviousDocument(document);
            }
        }
        return null;
    }

    getImageCount() {
        return this.imageCount;
    }
}

function sameImage(a, b) {
    return a.document === b.document && a.index === b.index;
}
