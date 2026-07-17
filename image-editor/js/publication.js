let cachedPublication;

/**
 * Given the root directory (URL) of the EPUB, get all the required information about the
 * publication (such as location of images).
 */
export async function discoverPublication() {
    // compute only once because the EPUB is expected to not be changed
    if (!cachedPublication) {

        // get parent directory of index.html
        const root = new URL("./", window.location.href).href;
        cachedPublication = new PublicationModel(
            new URL("ebraille/package.opf", root),
            {
                spine: [
                    {
                        href: "chapter1.html",
                        images: 2
                    },
                    {
                        href: "chapter2.html",
                        images: 1
                    }
                ]
            }
        );
    }
    return cachedPublication;
}

class PublicationModel {

    constructor(opfLocation, opfData) {
        this.opfLocation = opfLocation;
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
