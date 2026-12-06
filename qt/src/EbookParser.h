#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace pustak {

struct ParsedBook {
    std::string detectedFormat;  // "epub" | "mobi" | "pdf" | ""
    std::string title;
    std::string author;
    std::vector<std::string> pages;
    std::string errorMessage;
};

class EbookParser {
public:
    // Inspect magic bytes (and optional filename/extension hint) to identify format.
    static std::string detectFormat(
        const uint8_t *data,
        size_t size,
        const std::string &filenameHint = {}
    );

    // Parse raw bytes of an EPUB, MOBI/PRC/AZW, or PDF file into UTF-8 readable pages.
    static ParsedBook parseBytes(
        const uint8_t *data,
        size_t size,
        const std::string &formatHint = {},
        const std::string &fallbackTitle = {}
    );

    // Convenience wrapper that reads a local file from disk and parses it.
    static ParsedBook parseFile(
        const std::string &filePath,
        const std::string &formatHint = {},
        const std::string &fallbackTitle = {}
    );

    // Helpers exposed for unit testing.
    static std::vector<uint8_t> decompressPalmDocLZ77(const uint8_t *src, size_t size);
    static std::string htmlToPlainText(const std::string &html);
    static std::vector<std::string> paginateText(const std::string &text, size_t targetCharsPerPage = 1650);
};

}  // namespace pustak
