# npm install --save-dev esbuild
BUILD = ./node_modules/.bin/esbuild
BUNDLE := image-editor/bundle.js
SOURCES := $(wildcard image-editor/src/*.js)
CSS := image-editor/ui.css
DIST_DIR := dist

.PHONY : all
all : $(BUNDLE)

.PHONY : run
run : $(BUNDLE)
	npx electron .

$(BUNDLE) : image-editor/src/app.js $(SOURCES)
	$(BUILD) $< --bundle \
	            --format=iife \
	            --outfile=$@

.PHONY : watch
watch :
	printf '%s\n' $(SOURCES) | entr make all

.PHONY : dist-win
dist-win : $(BUNDLE)
	npx electron-builder --win --x64

.PHONY : clean
clean :
	rm -f $(BUNDLE)
	rm -rf $(DIST_DIR)
