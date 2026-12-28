import { loadSession, saveSession } from "./state.js";
import { openPage } from "./page-loader.js";

/**
 * Select and highlight the specified image, possibly after loading the correct page.
 */
async function goToImage(image, callback) {
    saveSession({currentImage: image});
    if (image) {
        // if the image is already on this page, simply highlight it, otherwise load the
        // correct page first
        if (loadSession().currentDocument != image.document) {
            await openPage(new URL(image.document));
            saveSession({currentDocument: image.document});
        }
    }
    await callback(image);
}

/**
 * Select the next image
 */
export async function goToNextImage(publication, callback, predicate = () => true) {
    const session = loadSession();
    let image = session.currentImage;
    do {
        image = image ? publication.getNextImage(image)
                      : session.currentDocument
                          ? publication.getNextImageFromStartOfDocument(session.currentDocument)
                          : publication.getFirstImage();
    } while (image && !(await predicate(image)));
    if (image)
        await goToImage(image, callback);
    else
        await goToNavigationPage(publication, callback);
    return image;
}

/**
 * Select the previous image
 */
export async function goToPreviousImage(publication, callback, predicate = () => true) {
    const session = loadSession();
    let image = session.currentImage;
    do {
        image = image ? publication.getPreviousImage(image)
                      : session.currentDocument
                          ? publication.getPreviousImageFromStartOfDocument(session.currentDocument)
                          : publication.getLastImage();
    } while (image && !(await predicate(image)));
    if (image)
        await goToImage(image, callback);
    else
        await goToNavigationPage(publication, callback);
    return image;
}

/**
 * Display the navigation page
 */
export async function goToNavigationPage(publication, callback) {
    await openPage(new URL(window.location.href)); // window.location still points to the original page: index.html
    saveSession({
        currentImage: null,
        currentDocument: null
    });
    await callback(null);
}
