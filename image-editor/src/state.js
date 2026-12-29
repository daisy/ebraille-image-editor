/**
 * Application state consists of a "session" part for the user interface, and a "editor state" part
 * to keep track of the changes made by the user.
 */

const SESSION_KEY = "image-editor-session";

let storedSession = {};

export function saveSession(session, persist = false) {
    Object.assign(storedSession, session);
    if (persist)
        // sessionStorage belongs to the browser tab, so is persisted even if we have
        // loaded a new page. There is however no reason to serialize/deserialize JSON if
        // we're not ever loading new pages (except if we care about recovering after
        // accidentally reloading the browser tab).
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(storedSession));
}

export function loadSession() {
    if (!storedSession) {
        const session = sessionStorage.getItem(SESSION_KEY);
        if (session)
            storedSession = JSON.parse(session);
        else
            storedSession = {
                toolbarMinimized: false,
                helpShown: false,
                currentImage: null,
                currentDocument: null
            };
    }
    return storedSession;
}

// FIXME: Replace MemoryStorage with a FileStorage that auto-persists to disk.
// That would make the explicit save command unnecessary (autosave).
class MemoryStorage {

    constructor() {
        this.state = {
            images: {}
        };
    }

    async saveState(state) {
        if (state.images) {
            Object.assign(this.state.images, state.images);
            const { images, ...rest} = state;
            Object.assign(this.state, rest);
        } else
            Object.assign(this.state, state);
    }

    async getImageInfo(image) {
        if (!(image.globalIndex in this.state.images)) {
            const info = {
                tactileSource: null,
                nonTactile: false,
                altText: null
            };
            this.saveState({images: {[image.globalIndex]: info}});
        }
        return this.state.images[image.globalIndex];
    }

    async setImageInfo(image, info) {
        Object.assign(await this.getImageInfo(image), info);
    }
}

const storedEditorState = new MemoryStorage();

export async function getImageInfo(image) {
    return storedEditorState.getImageInfo(image);
}

export async function setImageInfo(image, info) {
    storedEditorState.setImageInfo(image, info);
    dirty = true;
}

let dirty = false;

export function isDirty() { return dirty; }
export function clearDirty() { dirty = false; }


