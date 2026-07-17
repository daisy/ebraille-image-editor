# npm install --save-dev esbuild
BUILD = ./node_modules/.bin/esbuild
BUNDLE := image-editor/js/bundle.js
SOURCES := $(shell find image-editor/js -type f -name '*.js' -not -name 'bundle.js')
CSS := image-editor/css/ui.css
DIST_DIR := dist

.PHONY : all
all : $(BUNDLE)

$(BUNDLE) : image-editor/js/app.js $(SOURCES)
	mkdir -p $(dir $@)
	$(BUILD) $< --bundle \
	            --format=iife \
	            --outfile=$@

.PHONY : watch
watch :
	printf '%s\n' $(SOURCES) | entr make all

.PHONY : clean
clean :
	rm -f $(BUNDLE)

.PHONY : dist
dist : dist.zip
dist.zip : $(BUNDLE) $(CSS) index.html $(shell find ebraille -type f)
	rm -rf $(DIST_DIR)
	mkdir $(DIST_DIR)
	cp -r index.html ebraille $(DIST_DIR)/
	mkdir -p $(DIST_DIR)/$(dir $(BUNDLE))
	cp $(BUNDLE) $(DIST_DIR)/$(dir $(BUNDLE))
	mkdir -p $(DIST_DIR)/$(dir $(CSS))
	cp $(CSS) $(DIST_DIR)/$(dir $(CSS))
	cd $(DIST_DIR) && zip -r $(CURDIR)/dist.zip .
