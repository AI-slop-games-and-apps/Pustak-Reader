#include "EbookParser.h"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstring>
#include <fstream>
#include <map>
#include <sstream>
#include <string_view>
#include <unordered_map>

#include <zlib.h>

namespace pustak {

namespace {

constexpr size_t kMaxUncompressedEntryBytes = 32 * 1024 * 1024;  // 32 MB safety cap
constexpr size_t kMaxExtractedPages = 2500;

uint16_t readU16LE(const uint8_t *p) {
    return static_cast<uint16_t>(p[0]) | (static_cast<uint16_t>(p[1]) << 8);
}

uint32_t readU32LE(const uint8_t *p) {
    return static_cast<uint32_t>(p[0]) |
           (static_cast<uint32_t>(p[1]) << 8) |
           (static_cast<uint32_t>(p[2]) << 16) |
           (static_cast<uint32_t>(p[3]) << 24);
}

uint16_t readU16BE(const uint8_t *p) {
    return (static_cast<uint16_t>(p[0]) << 8) | static_cast<uint16_t>(p[1]);
}

uint32_t readU32BE(const uint8_t *p) {
    return (static_cast<uint32_t>(p[0]) << 24) |
           (static_cast<uint32_t>(p[1]) << 16) |
           (static_cast<uint32_t>(p[2]) << 8) |
           static_cast<uint32_t>(p[3]);
}

std::string toLowerAscii(std::string s) {
    for (char &c : s) {
        if (c >= 'A' && c <= 'Z') c = static_cast<char>(c - 'A' + 'a');
    }
    return s;
}

std::string trimWhitespace(const std::string &s) {
    size_t start = 0;
    while (start < s.size() && std::isspace(static_cast<unsigned char>(s[start]))) {
        ++start;
    }
    size_t end = s.size();
    while (end > start && std::isspace(static_cast<unsigned char>(s[end - 1]))) {
        --end;
    }
    return s.substr(start, end - start);
}

void appendUtf8Codepoint(std::string &out, uint32_t cp) {
    if (cp == 0 || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) {
        return;
    }
    if (cp < 0x80) {
        out.push_back(static_cast<char>(cp));
    } else if (cp < 0x800) {
        out.push_back(static_cast<char>(0xC0 | (cp >> 6)));
        out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
    } else if (cp < 0x10000) {
        out.push_back(static_cast<char>(0xE0 | (cp >> 12)));
        out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
        out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
    } else {
        out.push_back(static_cast<char>(0xF0 | (cp >> 18)));
        out.push_back(static_cast<char>(0x80 | ((cp >> 12) & 0x3F)));
        out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
        out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
    }
}

std::string cp1252ToUtf8(const uint8_t *data, size_t len) {
    static const uint16_t kWin1252Table[32] = {
        0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021,
        0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008D, 0x017D, 0x008F,
        0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014,
        0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x009D, 0x017E, 0x0178
    };
    std::string out;
    out.reserve(len + len / 8);
    for (size_t i = 0; i < len; ++i) {
        uint8_t b = data[i];
        if (b < 0x80) {
            out.push_back(static_cast<char>(b));
        } else if (b < 0xA0) {
            appendUtf8Codepoint(out, kWin1252Table[b - 0x80]);
        } else {
            appendUtf8Codepoint(out, b);
        }
    }
    return out;
}

// Ensures a string is valid UTF-8 and free of binary control bytes.
std::string sanitizeUtf8(const std::string &in) {
    std::string out;
    out.reserve(in.size());
    const size_t n = in.size();
    size_t i = 0;
    while (i < n) {
        uint8_t c = static_cast<uint8_t>(in[i]);
        if (c < 0x80) {
            if (c == '\n' || c == '\t' || c >= 0x20) {
                out.push_back(static_cast<char>(c));
            } else if (c == '\r') {
                if (i + 1 >= n || in[i + 1] != '\n') {
                    out.push_back('\n');
                }
            }
            ++i;
        } else if ((c & 0xE0) == 0xC0 && i + 1 < n && (static_cast<uint8_t>(in[i + 1]) & 0xC0) == 0x80) {
            out.append(in, i, 2);
            i += 2;
        } else if ((c & 0xF0) == 0xE0 && i + 2 < n &&
                   (static_cast<uint8_t>(in[i + 1]) & 0xC0) == 0x80 &&
                   (static_cast<uint8_t>(in[i + 2]) & 0xC0) == 0x80) {
            out.append(in, i, 3);
            i += 3;
        } else if ((c & 0xF8) == 0xF0 && i + 3 < n &&
                   (static_cast<uint8_t>(in[i + 1]) & 0xC0) == 0x80 &&
                   (static_cast<uint8_t>(in[i + 2]) & 0xC0) == 0x80 &&
                   (static_cast<uint8_t>(in[i + 3]) & 0xC0) == 0x80) {
            out.append(in, i, 4);
            i += 4;
        } else {
            // Invalid UTF-8 byte: interpret as Windows-1252 printable if possible.
            uint8_t single = c;
            if (single >= 0x80) {
                out += cp1252ToUtf8(&single, 1);
            }
            ++i;
        }
    }
    return out;
}

bool inflateBuffer(const uint8_t *src, size_t srcLen, int windowBits, std::vector<uint8_t> &dest) {
    dest.clear();
    if (!src || srcLen == 0) return false;

    z_stream zs{};
    zs.next_in = const_cast<Bytef *>(reinterpret_cast<const Bytef *>(src));
    zs.avail_in = static_cast<uInt>(srcLen);

    if (inflateInit2(&zs, windowBits) != Z_OK) {
        return false;
    }

    uint8_t chunk[32768];
    int ret = Z_OK;
    while (ret == Z_OK) {
        zs.next_out = chunk;
        zs.avail_out = sizeof(chunk);
        ret = inflate(&zs, Z_NO_FLUSH);
        size_t produced = sizeof(chunk) - zs.avail_out;
        if (produced > 0) {
            if (dest.size() + produced > kMaxUncompressedEntryBytes) {
                inflateEnd(&zs);
                return false;
            }
            dest.insert(dest.end(), chunk, chunk + produced);
        }
        if (ret == Z_STREAM_END) {
            break;
        }
        if (ret != Z_OK && ret != Z_BUF_ERROR) {
            break;
        }
        if (ret == Z_BUF_ERROR && produced == 0) {
            break;
        }
    }

    inflateEnd(&zs);
    return !dest.empty() && (ret == Z_STREAM_END || ret == Z_OK || ret == Z_BUF_ERROR);
}

std::string decodeHtmlEntities(const std::string &in) {
    std::string out;
    out.reserve(in.size());
    for (size_t i = 0; i < in.size(); ++i) {
        if (in[i] != '&') {
            out.push_back(in[i]);
            continue;
        }
        size_t semi = in.find(';', i + 1);
        if (semi == std::string::npos || semi - i > 12) {
            out.push_back('&');
            continue;
        }
        std::string ent = in.substr(i + 1, semi - i - 1);
        if (!ent.empty() && ent[0] == '#') {
            uint32_t cp = 0;
            bool ok = false;
            try {
                if (ent.size() > 1 && (ent[1] == 'x' || ent[1] == 'X')) {
                    cp = static_cast<uint32_t>(std::stoul(ent.substr(2), nullptr, 16));
                    ok = true;
                } else {
                    cp = static_cast<uint32_t>(std::stoul(ent.substr(1), nullptr, 10));
                    ok = true;
                }
            } catch (...) {
                ok = false;
            }
            if (ok && cp > 0) {
                appendUtf8Codepoint(out, cp);
                i = semi;
                continue;
            }
        } else if (ent == "amp") {
            out.push_back('&');
            i = semi;
            continue;
        } else if (ent == "lt") {
            out.push_back('<');
            i = semi;
            continue;
        } else if (ent == "gt") {
            out.push_back('>');
            i = semi;
            continue;
        } else if (ent == "quot") {
            out.push_back('"');
            i = semi;
            continue;
        } else if (ent == "apos") {
            out.push_back('\'');
            i = semi;
            continue;
        } else if (ent == "nbsp") {
            out.push_back(' ');
            i = semi;
            continue;
        } else if (ent == "mdash") {
            appendUtf8Codepoint(out, 0x2014);
            i = semi;
            continue;
        } else if (ent == "ndash") {
            appendUtf8Codepoint(out, 0x2013);
            i = semi;
            continue;
        } else if (ent == "hellip") {
            appendUtf8Codepoint(out, 0x2026);
            i = semi;
            continue;
        } else if (ent == "lsquo") {
            appendUtf8Codepoint(out, 0x2018);
            i = semi;
            continue;
        } else if (ent == "rsquo") {
            appendUtf8Codepoint(out, 0x2019);
            i = semi;
            continue;
        } else if (ent == "ldquo") {
            appendUtf8Codepoint(out, 0x201C);
            i = semi;
            continue;
        } else if (ent == "rdquo") {
            appendUtf8Codepoint(out, 0x201D);
            i = semi;
            continue;
        } else if (ent == "copy") {
            appendUtf8Codepoint(out, 0x00A9);
            i = semi;
            continue;
        } else if (ent == "bull") {
            appendUtf8Codepoint(out, 0x2022);
            i = semi;
            continue;
        }
        out.push_back('&');
    }
    return out;
}

std::string percentDecode(const std::string &in) {
    std::string out;
    out.reserve(in.size());
    for (size_t i = 0; i < in.size(); ++i) {
        if (in[i] == '%' && i + 2 < in.size() &&
            std::isxdigit(static_cast<unsigned char>(in[i + 1])) &&
            std::isxdigit(static_cast<unsigned char>(in[i + 2]))) {
            auto hexVal = [](char c) -> int {
                if (c >= '0' && c <= '9') return c - '0';
                if (c >= 'a' && c <= 'f') return c - 'a' + 10;
                return c - 'A' + 10;
            };
            char decoded = static_cast<char>((hexVal(in[i + 1]) << 4) | hexVal(in[i + 2]));
            out.push_back(decoded);
            i += 2;
        } else {
            out.push_back(in[i]);
        }
    }
    return out;
}

std::string normalizeZipPath(const std::string &rawPath) {
    std::string path = percentDecode(rawPath);
    for (char &c : path) {
        if (c == '\\') c = '/';
    }
    // Strip fragment (#...) or query (?...)
    size_t hashPos = path.find('#');
    if (hashPos != std::string::npos) path.resize(hashPos);
    size_t qPos = path.find('?');
    if (qPos != std::string::npos) path.resize(qPos);

    std::vector<std::string> parts;
    std::stringstream ss(path);
    std::string seg;
    while (std::getline(ss, seg, '/')) {
        if (seg.empty() || seg == ".") continue;
        if (seg == "..") {
            if (!parts.empty()) parts.pop_back();
        } else {
            parts.push_back(seg);
        }
    }
    std::string res;
    for (size_t i = 0; i < parts.size(); ++i) {
        if (i > 0) res.push_back('/');
        res += parts[i];
    }
    return res;
}

std::string extractXmlAttr(const std::string &tag, const std::string &attrName) {
    std::string lowerTag = toLowerAscii(tag);
    std::string lowerAttr = toLowerAscii(attrName);

    size_t pos = 0;
    while ((pos = lowerTag.find(lowerAttr, pos)) != std::string::npos) {
        bool validBefore = (pos == 0 || std::isspace(static_cast<unsigned char>(lowerTag[pos - 1])) ||
                            lowerTag[pos - 1] == '<');
        size_t after = pos + lowerAttr.size();
        while (after < lowerTag.size() && std::isspace(static_cast<unsigned char>(lowerTag[after]))) {
            ++after;
        }
        if (validBefore && after < tag.size() && tag[after] == '=') {
            ++after;
            while (after < tag.size() && std::isspace(static_cast<unsigned char>(tag[after]))) {
                ++after;
            }
            if (after < tag.size() && (tag[after] == '"' || tag[after] == '\'')) {
                char quote = tag[after++];
                size_t close = tag.find(quote, after);
                if (close != std::string::npos) {
                    return decodeHtmlEntities(tag.substr(after, close - after));
                }
            }
        }
        pos += lowerAttr.size();
    }
    return {};
}

std::string extractFirstTagText(const std::string &xml, const std::string &localTagName) {
    std::string lower = toLowerAscii(xml);
    std::string needle = toLowerAscii(localTagName);
    size_t pos = 0;
    while ((pos = lower.find('<', pos)) != std::string::npos) {
        size_t close = lower.find('>', pos + 1);
        if (close == std::string::npos) break;
        std::string inside = lower.substr(pos + 1, close - pos - 1);
        if (!inside.empty() && inside[0] != '/' && inside[0] != '!' && inside[0] != '?') {
            // Extract tag name (strip namespace prefix like dc:)
            size_t nameEnd = 0;
            while (nameEnd < inside.size() && !std::isspace(static_cast<unsigned char>(inside[nameEnd])) &&
                   inside[nameEnd] != '/') {
                ++nameEnd;
            }
            std::string fullName = inside.substr(0, nameEnd);
            size_t colon = fullName.rfind(':');
            std::string shortName = (colon == std::string::npos) ? fullName : fullName.substr(colon + 1);
            if (shortName == needle) {
                std::string endNeedle = "</" + fullName;
                size_t endPos = lower.find(endNeedle, close + 1);
                if (endPos != std::string::npos) {
                    std::string body = xml.substr(close + 1, endPos - close - 1);
                    // Remove any inner tags
                    std::string plain;
                    bool inTag = false;
                    for (char c : body) {
                        if (c == '<') inTag = true;
                        else if (c == '>') inTag = false;
                        else if (!inTag) plain.push_back(c);
                    }
                    return trimWhitespace(decodeHtmlEntities(plain));
                }
            }
        }
        pos = close + 1;
    }
    return {};
}

// ============================================================================
// ZIP Archive Reader (Central Directory + Store / Raw DEFLATE)
// ============================================================================

struct ZipEntry {
    std::string name;
    uint16_t method = 0;
    uint32_t compressedSize = 0;
    uint32_t uncompressedSize = 0;
    uint32_t localHeaderOffset = 0;
};

class ZipReader {
public:
    bool open(const uint8_t *data, size_t size) {
        m_data = data;
        m_size = size;
        m_entries.clear();
        m_lookup.clear();
        if (!data || size < 22) return false;

        // Locate End of Central Directory (EOCD) signature 0x06054b50
        size_t maxSearch = std::min<size_t>(size, 65557);
        size_t eocdPos = std::string::npos;
        for (size_t i = size - 22; ; --i) {
            if (readU32LE(data + i) == 0x06054B50u) {
                eocdPos = i;
                break;
            }
            if (i == size - maxSearch || i == 0) break;
        }
        if (eocdPos == std::string::npos) return false;

        uint16_t totalEntries = readU16LE(data + eocdPos + 10);
        uint32_t cdSize = readU32LE(data + eocdPos + 12);
        uint32_t cdOffset = readU32LE(data + eocdPos + 16);
        if (static_cast<size_t>(cdOffset) + cdSize > size) return false;

        size_t pos = cdOffset;
        for (uint16_t idx = 0; idx < totalEntries && pos + 46 <= size; ++idx) {
            if (readU32LE(data + pos) != 0x02014B50u) break;
            uint16_t method = readU16LE(data + pos + 10);
            uint32_t compSize = readU32LE(data + pos + 20);
            uint32_t uncompSize = readU32LE(data + pos + 24);
            uint16_t nameLen = readU16LE(data + pos + 28);
            uint16_t extraLen = readU16LE(data + pos + 30);
            uint16_t commentLen = readU16LE(data + pos + 32);
            uint32_t localOff = readU32LE(data + pos + 42);

            if (pos + 46 + nameLen > size) break;
            std::string name(reinterpret_cast<const char *>(data + pos + 46), nameLen);
            std::string normName = normalizeZipPath(name);

            ZipEntry e{normName, method, compSize, uncompSize, localOff};
            m_lookup[toLowerAscii(normName)] = m_entries.size();
            m_entries.push_back(std::move(e));

            pos += 46 + nameLen + extraLen + commentLen;
        }
        return !m_entries.empty();
    }

    bool readEntry(const std::string &path, std::string &out) const {
        auto it = m_lookup.find(toLowerAscii(normalizeZipPath(path)));
        if (it == m_lookup.end()) return false;
        const ZipEntry &e = m_entries[it->second];

        if (static_cast<size_t>(e.localHeaderOffset) + 30 > m_size) return false;
        const uint8_t *lh = m_data + e.localHeaderOffset;
        if (readU32LE(lh) != 0x04034B50u) return false;

        uint16_t localNameLen = readU16LE(lh + 26);
        uint16_t localExtraLen = readU16LE(lh + 28);
        size_t dataOffset = static_cast<size_t>(e.localHeaderOffset) + 30 + localNameLen + localExtraLen;
        if (dataOffset + e.compressedSize > m_size) return false;

        const uint8_t *compData = m_data + dataOffset;
        if (e.method == 0) {
            out.assign(reinterpret_cast<const char *>(compData), e.compressedSize);
            return true;
        }
        if (e.method == 8) {
            std::vector<uint8_t> inflated;
            if (!inflateBuffer(compData, e.compressedSize, -MAX_WBITS, inflated)) {
                return false;
            }
            out.assign(reinterpret_cast<const char *>(inflated.data()), inflated.size());
            return true;
        }
        return false;
    }

    const std::vector<ZipEntry> &entries() const { return m_entries; }

private:
    const uint8_t *m_data = nullptr;
    size_t m_size = 0;
    std::vector<ZipEntry> m_entries;
    std::unordered_map<std::string, size_t> m_lookup;
};

// ============================================================================
// EPUB Parser
// ============================================================================

ParsedBook parseEpub(const uint8_t *data, size_t size, const std::string &fallbackTitle) {
    ParsedBook result;
    result.detectedFormat = "epub";
    result.title = fallbackTitle;

    ZipReader zip;
    if (!zip.open(data, size)) {
        result.errorMessage = "Could not read EPUB archive structure.";
        return result;
    }

    // 1. Locate OPF package path from META-INF/container.xml
    std::string opfPath;
    std::string containerXml;
    if (zip.readEntry("META-INF/container.xml", containerXml)) {
        size_t pos = 0;
        std::string lower = toLowerAscii(containerXml);
        size_t rf = lower.find("rootfile");
        if (rf != std::string::npos) {
            size_t tagStart = containerXml.rfind('<', rf);
            size_t tagEnd = containerXml.find('>', rf);
            if (tagStart != std::string::npos && tagEnd != std::string::npos) {
                opfPath = normalizeZipPath(extractXmlAttr(containerXml.substr(tagStart, tagEnd - tagStart + 1), "full-path"));
            }
        }
        (void)pos;
    }

    if (opfPath.empty()) {
        for (const auto &entry : zip.entries()) {
            std::string low = toLowerAscii(entry.name);
            if (low.size() > 4 && low.substr(low.size() - 4) == ".opf") {
                opfPath = entry.name;
                break;
            }
        }
    }

    std::string opfDir;
    size_t slash = opfPath.rfind('/');
    if (slash != std::string::npos) {
        opfDir = opfPath.substr(0, slash + 1);
    }

    std::vector<std::string> spinePaths;
    std::string opfXml;
    if (!opfPath.empty() && zip.readEntry(opfPath, opfXml)) {
        std::string title = extractFirstTagText(opfXml, "title");
        std::string author = extractFirstTagText(opfXml, "creator");
        if (!title.empty()) result.title = sanitizeUtf8(title);
        if (!author.empty()) result.author = sanitizeUtf8(author);

        std::unordered_map<std::string, std::string> manifestHref;
        std::unordered_map<std::string, std::string> manifestType;

        size_t pos = 0;
        while ((pos = opfXml.find('<', pos)) != std::string::npos) {
            size_t end = opfXml.find('>', pos + 1);
            if (end == std::string::npos) break;
            std::string tag = opfXml.substr(pos, end - pos + 1);
            std::string lowTag = toLowerAscii(tag);

            if (lowTag.rfind("<item", 0) == 0 && lowTag.rfind("<itemref", 0) != 0) {
                std::string id = extractXmlAttr(tag, "id");
                std::string href = extractXmlAttr(tag, "href");
                std::string mediaType = toLowerAscii(extractXmlAttr(tag, "media-type"));
                if (!id.empty() && !href.empty()) {
                    manifestHref[id] = normalizeZipPath(opfDir + href);
                    manifestType[id] = mediaType;
                }
            } else if (lowTag.rfind("<itemref", 0) == 0) {
                std::string idref = extractXmlAttr(tag, "idref");
                auto it = manifestHref.find(idref);
                if (it != manifestHref.end()) {
                    const std::string &mt = manifestType[idref];
                    if (mt.empty() || mt.find("html") != std::string::npos || mt.find("xml") != std::string::npos) {
                        spinePaths.push_back(it->second);
                    }
                }
            }
            pos = end + 1;
        }
    }

    // Fallback: collect all xhtml/html entries sorted by path
    if (spinePaths.empty()) {
        for (const auto &entry : zip.entries()) {
            std::string low = toLowerAscii(entry.name);
            auto endsWith = [&](const std::string &suf) {
                return low.size() >= suf.size() && low.compare(low.size() - suf.size(), suf.size(), suf) == 0;
            };
            if (endsWith(".xhtml") || endsWith(".html") || endsWith(".htm")) {
                spinePaths.push_back(entry.name);
            }
        }
        std::sort(spinePaths.begin(), spinePaths.end());
    }

    for (const auto &chapterPath : spinePaths) {
        if (result.pages.size() >= kMaxExtractedPages) break;
        std::string rawHtml;
        if (!zip.readEntry(chapterPath, rawHtml)) continue;
        std::string plain = EbookParser::htmlToPlainText(rawHtml);
        if (plain.empty()) continue;

        auto chapterPages = EbookParser::paginateText(plain);
        for (auto &pg : chapterPages) {
            if (result.pages.size() >= kMaxExtractedPages) break;
            if (!pg.empty()) {
                result.pages.push_back(std::move(pg));
            }
        }
    }

    if (result.pages.empty()) {
        result.errorMessage = "No readable text chapters were found in this EPUB file.";
    }
    return result;
}

// ============================================================================
// MOBI / PRC / AZW Parser (PalmDB + PalmDOC LZ77 + EXTH)
// ============================================================================

size_t readTrailingVarIntSize(const uint8_t *data, size_t len) {
    size_t val = 0;
    size_t shift = 0;
    size_t pos = len;
    while (pos > 0 && shift < 28) {
        --pos;
        uint8_t b = data[pos];
        val |= static_cast<size_t>(b & 0x7F) << shift;
        shift += 7;
        if (b & 0x80) break;
    }
    return val;
}

size_t trimMobiTrailingBytes(const uint8_t *data, size_t len, uint16_t extraFlags) {
    size_t end = len;
    // Bits 1..15 indicate trailing data entries encoded as backward variable-width ints
    for (int bit = 15; bit >= 1; --bit) {
        if ((extraFlags & (1u << bit)) != 0 && end > 0) {
            size_t trail = readTrailingVarIntSize(data, end);
            if (trail > 0 && trail <= end) {
                end -= trail;
            }
        }
    }
    // Bit 0 indicates multibyte character overlap count in the last byte
    if ((extraFlags & 1u) != 0 && end > 0) {
        size_t overlap = (data[end - 1] & 0x03) + 1;
        if (overlap <= end) {
            end -= overlap;
        }
    }
    return end;
}

ParsedBook parseMobi(const uint8_t *data, size_t size, const std::string &fallbackTitle) {
    ParsedBook result;
    result.detectedFormat = "mobi";
    result.title = fallbackTitle;

    if (size < 86) {
        result.errorMessage = "MOBI file is too small or truncated.";
        return result;
    }

    // PalmDB header name fallback
    std::string pdbName;
    for (size_t i = 0; i < 32 && data[i] != 0; ++i) {
        char c = static_cast<char>(data[i]);
        pdbName.push_back(c == '_' ? ' ' : c);
    }
    pdbName = trimWhitespace(sanitizeUtf8(pdbName));
    if (!pdbName.empty() && result.title.empty()) {
        result.title = pdbName;
    }

    uint16_t numRecords = readU16BE(data + 76);
    if (numRecords < 2 || 78 + static_cast<size_t>(numRecords) * 8 > size) {
        result.errorMessage = "Invalid PalmDB record table in MOBI file.";
        return result;
    }

    std::vector<uint32_t> offsets(numRecords);
    for (uint16_t i = 0; i < numRecords; ++i) {
        offsets[i] = readU32BE(data + 78 + i * 8);
    }

    auto recordSlice = [&](uint16_t idx, const uint8_t *&ptr, size_t &len) -> bool {
        if (idx >= numRecords) return false;
        uint32_t start = offsets[idx];
        uint32_t end = (idx + 1 < numRecords) ? offsets[idx + 1] : static_cast<uint32_t>(size);
        if (start >= size || end > size || end < start) return false;
        ptr = data + start;
        len = end - start;
        return true;
    };

    const uint8_t *rec0 = nullptr;
    size_t rec0Len = 0;
    if (!recordSlice(0, rec0, rec0Len) || rec0Len < 16) {
        result.errorMessage = "Missing MOBI header record.";
        return result;
    }

    uint16_t compression = readU16BE(rec0 + 0);
    uint16_t textRecordCount = readU16BE(rec0 + 8);
    uint16_t encryptionType = readU16BE(rec0 + 12);

    if (encryptionType != 0) {
        result.errorMessage = "This MOBI/AZW file is DRM-encrypted and cannot be read without removing DRM.";
        return result;
    }

    uint32_t textEncoding = 65001;  // UTF-8 default
    uint16_t extraFlags = 0;

    if (rec0Len >= 36 && std::memcmp(rec0 + 16, "MOBI", 4) == 0) {
        uint32_t mobiHeaderLen = readU32BE(rec0 + 20);
        textEncoding = readU32BE(rec0 + 28);

        if (rec0Len >= 92) {
            uint32_t fullNameOffset = readU32BE(rec0 + 84);
            uint32_t fullNameLen = readU32BE(rec0 + 88);
            if (fullNameLen > 0 && fullNameOffset + fullNameLen <= rec0Len) {
                std::string rawTitle(reinterpret_cast<const char *>(rec0 + fullNameOffset), fullNameLen);
                std::string cleanTitle = trimWhitespace(
                    textEncoding == 1252
                        ? cp1252ToUtf8(rec0 + fullNameOffset, fullNameLen)
                        : sanitizeUtf8(rawTitle)
                );
                if (!cleanTitle.empty()) {
                    result.title = cleanTitle;
                }
            }
        }

        if (mobiHeaderLen >= 228 && rec0Len >= 244) {
            extraFlags = readU16BE(rec0 + 242);
        }

        // Parse EXTH header for Author (100) and Updated Title (503)
        if (rec0Len >= 132) {
            uint32_t exthFlags = readU32BE(rec0 + 128);
            size_t exthOffset = 16 + mobiHeaderLen;
            if ((exthFlags & 0x40u) != 0 && exthOffset + 12 <= rec0Len &&
                std::memcmp(rec0 + exthOffset, "EXTH", 4) == 0) {
                uint32_t exthCount = readU32BE(rec0 + exthOffset + 8);
                size_t p = exthOffset + 12;
                for (uint32_t k = 0; k < exthCount && p + 8 <= rec0Len; ++k) {
                    uint32_t rType = readU32BE(rec0 + p);
                    uint32_t rLen = readU32BE(rec0 + p + 4);
                    if (rLen < 8 || p + rLen > rec0Len) break;
                    const uint8_t *valPtr = rec0 + p + 8;
                    size_t valLen = rLen - 8;
                    if (rType == 100 && valLen > 0) {
                        result.author = trimWhitespace(
                            textEncoding == 1252 ? cp1252ToUtf8(valPtr, valLen)
                                                 : sanitizeUtf8(std::string(reinterpret_cast<const char *>(valPtr), valLen))
                        );
                    } else if (rType == 503 && valLen > 0) {
                        std::string updatedTitle = trimWhitespace(
                            textEncoding == 1252 ? cp1252ToUtf8(valPtr, valLen)
                                                 : sanitizeUtf8(std::string(reinterpret_cast<const char *>(valPtr), valLen))
                        );
                        if (!updatedTitle.empty()) result.title = updatedTitle;
                    }
                    p += rLen;
                }
            }
        }
    }

    if (compression == 17480) {
        result.errorMessage = "This MOBI file uses HUFF/CDIC compression, which is not yet supported. Convert to EPUB or standard MOBI.";
        return result;
    }

    std::vector<uint8_t> combinedRaw;
    uint16_t maxRec = std::min<uint16_t>(textRecordCount, static_cast<uint16_t>(numRecords - 1));
    for (uint16_t r = 1; r <= maxRec; ++r) {
        const uint8_t *recPtr = nullptr;
        size_t recLen = 0;
        if (!recordSlice(r, recPtr, recLen) || recLen == 0) continue;

        size_t usableLen = trimMobiTrailingBytes(recPtr, recLen, extraFlags);
        if (usableLen == 0) continue;

        if (compression == 1) {
            combinedRaw.insert(combinedRaw.end(), recPtr, recPtr + usableLen);
        } else if (compression == 2) {
            auto decomp = EbookParser::decompressPalmDocLZ77(recPtr, usableLen);
            combinedRaw.insert(combinedRaw.end(), decomp.begin(), decomp.end());
        } else {
            break;
        }
        if (combinedRaw.size() > kMaxUncompressedEntryBytes) break;
    }

    if (combinedRaw.empty()) {
        result.errorMessage = "Could not extract text records from this MOBI file.";
        return result;
    }

    std::string decodedHtml = (textEncoding == 1252)
        ? cp1252ToUtf8(combinedRaw.data(), combinedRaw.size())
        : sanitizeUtf8(std::string(reinterpret_cast<const char *>(combinedRaw.data()), combinedRaw.size()));

    std::string plain = EbookParser::htmlToPlainText(decodedHtml);
    result.pages = EbookParser::paginateText(plain);
    if (result.pages.empty()) {
        result.errorMessage = "No readable text found in this MOBI file.";
    }
    return result;
}

// ============================================================================
// PDF Text Extractor (FlateDecode + ToUnicode CMap + BT..ET Tj/TJ)
// ============================================================================

int hexDigitVal(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

std::string hexToUtf16OrUtf8(const std::string &hex) {
    std::string clean;
    for (char c : hex) {
        if (hexDigitVal(c) >= 0) clean.push_back(c);
    }
    if (clean.size() % 2 == 1) clean.push_back('0');
    std::vector<uint8_t> bytes;
    bytes.reserve(clean.size() / 2);
    for (size_t i = 0; i + 1 < clean.size(); i += 2) {
        bytes.push_back(static_cast<uint8_t>((hexDigitVal(clean[i]) << 4) | hexDigitVal(clean[i + 1])));
    }
    if (bytes.size() >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF) {
        std::string out;
        for (size_t i = 2; i + 1 < bytes.size(); i += 2) {
            uint16_t u = static_cast<uint16_t>((bytes[i] << 8) | bytes[i + 1]);
            appendUtf8Codepoint(out, u);
        }
        return out;
    }
    return cp1252ToUtf8(bytes.data(), bytes.size());
}

std::string decodePdfLiteralString(const std::string &src, size_t &pos) {
    // Assumes src[pos] == '('
    ++pos;
    std::vector<uint8_t> raw;
    int depth = 1;
    while (pos < src.size() && depth > 0) {
        char c = src[pos++];
        if (c == '\\' && pos < src.size()) {
            char next = src[pos++];
            switch (next) {
                case 'n': raw.push_back('\n'); break;
                case 'r': raw.push_back('\r'); break;
                case 't': raw.push_back('\t'); break;
                case 'b': raw.push_back('\b'); break;
                case 'f': raw.push_back('\f'); break;
                case '(': raw.push_back('('); break;
                case ')': raw.push_back(')'); break;
                case '\\': raw.push_back('\\'); break;
                case '\r':
                    if (pos < src.size() && src[pos] == '\n') ++pos;
                    break;
                case '\n':
                    break;
                default:
                    if (next >= '0' && next <= '7') {
                        int oct = next - '0';
                        for (int k = 0; k < 2 && pos < src.size() && src[pos] >= '0' && src[pos] <= '7'; ++k) {
                            oct = oct * 8 + (src[pos++] - '0');
                        }
                        raw.push_back(static_cast<uint8_t>(oct & 0xFF));
                    } else {
                        raw.push_back(static_cast<uint8_t>(next));
                    }
                    break;
            }
        } else if (c == '(') {
            ++depth;
            raw.push_back('(');
        } else if (c == ')') {
            --depth;
            if (depth > 0) raw.push_back(')');
        } else {
            raw.push_back(static_cast<uint8_t>(c));
        }
    }
    if (raw.size() >= 2 && raw[0] == 0xFE && raw[1] == 0xFF) {
        std::string out;
        for (size_t i = 2; i + 1 < raw.size(); i += 2) {
            uint16_t u = static_cast<uint16_t>((raw[i] << 8) | raw[i + 1]);
            appendUtf8Codepoint(out, u);
        }
        return out;
    }
    return cp1252ToUtf8(raw.data(), raw.size());
}

using CMapTable = std::unordered_map<uint32_t, std::string>;

std::string unicodeHexToUtf8(const std::string &hexStr) {
    std::string clean;
    for (char c : hexStr) {
        if (hexDigitVal(c) >= 0) clean.push_back(c);
    }
    if (clean.size() % 4 == 0 && clean.size() >= 4) {
        std::string out;
        for (size_t i = 0; i + 3 < clean.size(); i += 4) {
            uint32_t cp = static_cast<uint32_t>(
                (hexDigitVal(clean[i]) << 12) |
                (hexDigitVal(clean[i + 1]) << 8) |
                (hexDigitVal(clean[i + 2]) << 4) |
                hexDigitVal(clean[i + 3])
            );
            appendUtf8Codepoint(out, cp);
        }
        return out;
    }
    if (clean.size() == 2) {
        uint32_t cp = static_cast<uint32_t>((hexDigitVal(clean[0]) << 4) | hexDigitVal(clean[1]));
        std::string out;
        appendUtf8Codepoint(out, cp);
        return out;
    }
    return {};
}

uint32_t parseHexUint(const std::string &hex) {
    uint32_t v = 0;
    for (char c : hex) {
        int d = hexDigitVal(c);
        if (d >= 0) v = (v << 4) | static_cast<uint32_t>(d);
    }
    return v;
}

void parseToUnicodeCMap(const std::string &stream, CMapTable &cmap, bool &hasTwoByteCodes) {
    auto nextHexToken = [&](size_t &p, size_t limit, std::string &outHex) -> bool {
        size_t lt = stream.find('<', p);
        if (lt == std::string::npos || lt >= limit) return false;
        size_t gt = stream.find('>', lt + 1);
        if (gt == std::string::npos || gt > limit) return false;
        outHex = stream.substr(lt + 1, gt - lt - 1);
        p = gt + 1;
        return true;
    };

    // beginbfchar ... endbfchar
    size_t pos = 0;
    while ((pos = stream.find("beginbfchar", pos)) != std::string::npos) {
        size_t end = stream.find("endbfchar", pos);
        if (end == std::string::npos) break;
        size_t cur = pos + 11;
        std::string srcHex, dstHex;
        while (nextHexToken(cur, end, srcHex) && nextHexToken(cur, end, dstHex)) {
            if (srcHex.size() >= 4) hasTwoByteCodes = true;
            uint32_t code = parseHexUint(srcHex);
            std::string mapped = unicodeHexToUtf8(dstHex);
            if (!mapped.empty()) cmap[code] = mapped;
        }
        pos = end + 9;
    }

    // beginbfrange ... endbfrange
    pos = 0;
    while ((pos = stream.find("beginbfrange", pos)) != std::string::npos) {
        size_t end = stream.find("endbfrange", pos);
        if (end == std::string::npos) break;
        size_t cur = pos + 12;
        std::string startHex, stopHex;
        while (nextHexToken(cur, end, startHex) && nextHexToken(cur, end, stopHex)) {
            if (startHex.size() >= 4) hasTwoByteCodes = true;
            uint32_t startCode = parseHexUint(startHex);
            uint32_t stopCode = parseHexUint(stopHex);
            while (cur < end && std::isspace(static_cast<unsigned char>(stream[cur]))) ++cur;
            if (cur < end && stream[cur] == '[') {
                size_t arrEnd = stream.find(']', cur);
                if (arrEnd == std::string::npos || arrEnd > end) break;
                size_t ac = cur + 1;
                std::string valHex;
                for (uint32_t code = startCode; code <= stopCode && nextHexToken(ac, arrEnd, valHex); ++code) {
                    std::string mapped = unicodeHexToUtf8(valHex);
                    if (!mapped.empty()) cmap[code] = mapped;
                }
                cur = arrEnd + 1;
            } else {
                std::string baseHex;
                if (!nextHexToken(cur, end, baseHex)) break;
                uint32_t baseUni = parseHexUint(baseHex);
                uint32_t count = (stopCode >= startCode && stopCode - startCode < 4096) ? (stopCode - startCode + 1) : 0;
                for (uint32_t offset = 0; offset < count; ++offset) {
                    std::string out;
                    appendUtf8Codepoint(out, baseUni + offset);
                    if (!out.empty()) cmap[startCode + offset] = out;
                }
            }
        }
        pos = end + 10;
    }
}

std::string decodePdfHexWithCMap(const std::string &hex, const CMapTable &cmap, bool twoByteHint) {
    std::string clean;
    for (char c : hex) {
        if (hexDigitVal(c) >= 0) clean.push_back(c);
    }
    if (clean.empty()) return {};
    if (clean.size() % 2 == 1) clean.push_back('0');

    if (!cmap.empty() && twoByteHint && clean.size() % 4 == 0) {
        std::string out;
        size_t hits = 0;
        for (size_t i = 0; i + 3 < clean.size(); i += 4) {
            uint32_t code = parseHexUint(clean.substr(i, 4));
            auto it = cmap.find(code);
            if (it != cmap.end()) {
                out += it->second;
                ++hits;
            } else if (code >= 0x20 && code <= 0x7E) {
                out.push_back(static_cast<char>(code));
            }
        }
        if (hits > 0) return out;
    }

    if (!cmap.empty()) {
        std::string out;
        size_t hits = 0;
        for (size_t i = 0; i + 1 < clean.size(); i += 2) {
            uint32_t code = parseHexUint(clean.substr(i, 2));
            auto it = cmap.find(code);
            if (it != cmap.end()) {
                out += it->second;
                ++hits;
            } else if (code >= 0x20 && code <= 0x7E) {
                out.push_back(static_cast<char>(code));
            }
        }
        if (hits > 0) return out;
    }

    return hexToUtf16OrUtf8(clean);
}

bool endsWithSentencePunctuation(const std::string &s) {
    size_t end = s.size();
    while (end > 0 && std::isspace(static_cast<unsigned char>(s[end - 1]))) --end;
    // Strip trailing ASCII quotes / parens
    while (end > 0 && (s[end - 1] == '"' || s[end - 1] == '\'' || s[end - 1] == ')' || s[end - 1] == ']')) --end;
    // Strip trailing UTF-8 curly closing quotes (U+201D = E2 80 9D, U+2019 = E2 80 99)
    if (end >= 3 && static_cast<uint8_t>(s[end - 3]) == 0xE2 && static_cast<uint8_t>(s[end - 2]) == 0x80 &&
        (static_cast<uint8_t>(s[end - 1]) == 0x9D || static_cast<uint8_t>(s[end - 1]) == 0x99)) {
        end -= 3;
    }
    if (end == 0) return false;
    char ch = s[end - 1];
    return ch == '.' || ch == '!' || ch == '?' || ch == ':';
}

std::string normalizePdfParagraphs(const std::string &raw) {
    std::string safe = sanitizeUtf8(raw);
    std::string out;
    out.reserve(safe.size());

    size_t pos = 0;
    while (pos < safe.size()) {
        size_t paraEnd = safe.find("\n\n", pos);
        std::string chunk = (paraEnd == std::string::npos)
            ? safe.substr(pos)
            : safe.substr(pos, paraEnd - pos);

        // Collapse all internal whitespace (spaces, tabs, stray single newlines) into a single space
        std::string collapsed;
        collapsed.reserve(chunk.size());
        bool prevSpace = false;
        for (char c : chunk) {
            if (c == ' ' || c == '\t' || c == '\n' || c == '\r') {
                if (!prevSpace && !collapsed.empty()) {
                    collapsed.push_back(' ');
                    prevSpace = true;
                }
            } else {
                collapsed.push_back(c);
                prevSpace = false;
            }
        }
        collapsed = trimWhitespace(collapsed);
        if (!collapsed.empty()) {
            if (!out.empty()) out += "\n\n";
            out += collapsed;
        }

        if (paraEnd == std::string::npos) break;
        pos = paraEnd + 2;
    }
    return out;
}

std::string extractTextFromPdfContentStream(const std::string &content, const CMapTable &cmap, bool twoByteHint) {
    std::string out;
    size_t pos = 0;
    const size_t n = content.size();

    double curX = 0.0;
    double curY = 0.0;
    double lineStartX = 0.0;
    double lineStartY = 0.0;
    double prevChunkEndX = 0.0;
    double leftMarginX = 1e9;
    double fontSize = 12.0;
    double matrixScaleY = 1.0;
    double leading = 0.0;
    double typicalLineStep = 0.0;
    size_t currentLineLen = 0;
    size_t maxLineLen = 0;
    bool hasCursor = false;

    auto effFontSize = [&]() -> double {
        double fs = fontSize * (matrixScaleY > 0.05 ? matrixScaleY : 1.0);
        return std::max(5.0, std::min(72.0, fs));
    };

    auto estimateGlyphWidth = [&](unsigned char ch) -> double {
        if (ch == ' ') return 0.28;
        if (ch == 'm' || ch == 'w' || ch == 'M' || ch == 'W') return 0.82;
        if (ch == 'i' || ch == 'l' || ch == 'I' || ch == 'j' || ch == 't' || ch == 'f' || ch == 'r' ||
            ch == '.' || ch == ',' || ch == ':' || ch == ';' || ch == '\'' || ch == '!' || ch == '|') {
            return 0.30;
        }
        if (ch >= 'A' && ch <= 'Z') return 0.66;
        if (ch >= 'a' && ch <= 'z') return 0.54;
        if (ch >= '0' && ch <= '9') return 0.56;
        return 0.52;
    };

    auto appendTextFragment = [&](const std::string &frag) {
        if (frag.empty()) return;
        out += frag;
        size_t glyphApprox = 0;
        double widthUnits = 0.0;
        for (unsigned char ch : frag) {
            if ((ch & 0xC0) != 0x80) {  // count UTF-8 codepoints
                ++glyphApprox;
                widthUnits += (ch < 0x80) ? estimateGlyphWidth(ch) : 0.60;
            }
        }
        currentLineLen += glyphApprox;
        if (currentLineLen > maxLineLen) maxLineLen = currentLineLen;
        prevChunkEndX += widthUnits * effFontSize();
    };

    auto handleMoveTo = [&](double newX, double newY, bool /*isAbsoluteTm*/) {
        const double fs = effFontSize();
        if (!hasCursor) {
            curX = lineStartX = prevChunkEndX = newX;
            curY = lineStartY = newY;
            if (newX < leftMarginX) leftMarginX = newX;
            hasCursor = true;
            return;
        }

        const double dy = std::abs(newY - curY);
        const double sameLineTolerance = std::max(2.0, fs * 0.38);

        if (dy <= sameLineTolerance) {
            // SAME LINE: never emit a newline (fixes P / ENGUIN and Jam / es word breaks!).
            // Only insert a space if horizontal jump exceeds kerning tolerance.
            const double gap = newX - prevChunkEndX;
            if (!out.empty() && out.back() != ' ' && out.back() != '\n') {
                if (gap > fs * 0.25) {
                    out.push_back(' ');
                    ++currentLineLen;
                }
            }
            curX = newX;
            curY = newY;
            prevChunkEndX = newX;
            return;
        }

        // MOVED TO A NEW LINE: update typical line spacing estimate
        if (dy >= fs * 0.7 && dy <= fs * 2.3) {
            typicalLineStep = (typicalLineStep <= 0.0)
                ? dy
                : (typicalLineStep * 0.7 + dy * 0.3);
        }
        if (newX < leftMarginX) {
            leftMarginX = newX;
        }

        const double paraGapThreshold = (typicalLineStep > 0.0)
            ? std::max(typicalLineStep * 1.38, fs * 1.55)
            : (fs * 1.65);

        const bool extraVerticalGap = dy > paraGapThreshold;
        const bool firstLineIndent = (leftMarginX < 1e8) && (newX > leftMarginX + fs * 0.75) && (currentLineLen > 0);
        const bool shortCompletedLine = (maxLineLen >= 28) &&
                                        (currentLineLen > 0) &&
                                        (currentLineLen < static_cast<size_t>(maxLineLen * 0.72)) &&
                                        endsWithSentencePunctuation(out);

        if (!out.empty()) {
            if (extraVerticalGap || firstLineIndent || shortCompletedLine) {
                // Real paragraph boundary
                while (!out.empty() && out.back() == ' ') out.pop_back();
                if (out.size() < 2 || out.compare(out.size() - 2, 2, "\n\n") != 0) {
                    if (out.back() == '\n') out.push_back('\n');
                    else out += "\n\n";
                }
            } else {
                // Soft line wrap within the same paragraph: join seamlessly so viewer wraps cleanly!
                if (out.size() >= 2 && out.back() == '-' &&
                    std::isalpha(static_cast<unsigned char>(out[out.size() - 2]))) {
                    out.pop_back();  // de-hyphenate soft line-break hyphen
                } else if (out.back() != ' ' && out.back() != '\n') {
                    out.push_back(' ');
                }
            }
        }

        curX = lineStartX = prevChunkEndX = newX;
        curY = lineStartY = newY;
        currentLineLen = 0;
    };

    while (pos < n) {
        size_t bt = content.find("BT", pos);
        if (bt == std::string::npos) break;
        bool validBefore = (bt == 0 || std::isspace(static_cast<unsigned char>(content[bt - 1])) || content[bt - 1] == '\n');
        bool validAfter = (bt + 2 < n && (std::isspace(static_cast<unsigned char>(content[bt + 2])) || content[bt + 2] == '/'));
        if (!validBefore || !validAfter) {
            pos = bt + 2;
            continue;
        }
        size_t et = content.find("ET", bt + 2);
        if (et == std::string::npos) et = n;

        size_t cur = bt + 2;
        std::string lastString;
        std::vector<double> recentNums;

        while (cur < et) {
            char c = content[cur];
            if (std::isspace(static_cast<unsigned char>(c))) {
                ++cur;
                continue;
            }
            if (c == '%') {
                while (cur < et && content[cur] != '\n' && content[cur] != '\r') ++cur;
                continue;
            }
            if (c == '(') {
                lastString = decodePdfLiteralString(content, cur);
                continue;
            }
            if (c == '<') {
                if (cur + 1 < et && content[cur + 1] == '<') {
                    // Skip PDF dictionary << ... >> (e.g. Tagged PDF marked content /P <</MCID 0>> BDC)
                    cur += 2;
                    int dictDepth = 1;
                    while (cur < et && dictDepth > 0) {
                        if (content[cur] == '(') {
                            decodePdfLiteralString(content, cur);
                        } else if (content[cur] == '<' && cur + 1 < et && content[cur + 1] == '<') {
                            ++dictDepth;
                            cur += 2;
                        } else if (content[cur] == '>' && cur + 1 < et && content[cur + 1] == '>') {
                            --dictDepth;
                            cur += 2;
                        } else {
                            ++cur;
                        }
                    }
                    continue;
                }
                if (cur + 1 < et) {
                    size_t gt = content.find('>', cur + 1);
                    if (gt == std::string::npos || gt > et) break;
                    std::string hex = content.substr(cur + 1, gt - cur - 1);
                    lastString = decodePdfHexWithCMap(hex, cmap, twoByteHint);
                    cur = gt + 1;
                    continue;
                }
                ++cur;
                continue;
            }
            if (c == '[') {
                ++cur;
                std::string joined;
                while (cur < et && content[cur] != ']') {
                    char ac = content[cur];
                    if (std::isspace(static_cast<unsigned char>(ac))) {
                        ++cur;
                    } else if (ac == '(') {
                        joined += decodePdfLiteralString(content, cur);
                    } else if (ac == '<' && cur + 1 < et && content[cur + 1] != '<') {
                        size_t gt = content.find('>', cur + 1);
                        if (gt == std::string::npos || gt > et) break;
                        joined += decodePdfHexWithCMap(content.substr(cur + 1, gt - cur - 1), cmap, twoByteHint);
                        cur = gt + 1;
                    } else if (ac == '-' || ac == '+' || ac == '.' || std::isdigit(static_cast<unsigned char>(ac))) {
                        size_t numStart = cur;
                        ++cur;
                        while (cur < et && (std::isdigit(static_cast<unsigned char>(content[cur])) || content[cur] == '.')) ++cur;
                        try {
                            double kern = std::stod(content.substr(numStart, cur - numStart));
                            // Only treat significant negative kerning as a word space (not small letter kerning)
                            if (kern < -220.0 && !joined.empty() && joined.back() != ' ') {
                                joined.push_back(' ');
                            }
                        } catch (...) {}
                    } else {
                        ++cur;
                    }
                }
                if (cur < et && content[cur] == ']') ++cur;
                lastString = joined;
                continue;
            }
            if (c == '-' || c == '+' || c == '.' || std::isdigit(static_cast<unsigned char>(c))) {
                size_t numStart = cur++;
                while (cur < et && (std::isdigit(static_cast<unsigned char>(content[cur])) || content[cur] == '.')) ++cur;
                try {
                    recentNums.push_back(std::stod(content.substr(numStart, cur - numStart)));
                    if (recentNums.size() > 6) recentNums.erase(recentNums.begin());
                } catch (...) {}
                continue;
            }
            if (c == '/') {
                ++cur;
                while (cur < et && !std::isspace(static_cast<unsigned char>(content[cur])) &&
                       content[cur] != '/' && content[cur] != '[' && content[cur] != '(' && content[cur] != '<' &&
                       content[cur] != ']' && content[cur] != '>') {
                    ++cur;
                }
                continue;
            }

            size_t opStart = cur;
            while (cur < et && !std::isspace(static_cast<unsigned char>(content[cur])) &&
                   content[cur] != '(' && content[cur] != '<' && content[cur] != '[' && content[cur] != '/') {
                ++cur;
            }
            if (cur == opStart) {
                ++cur;
                continue;
            }
            std::string op = content.substr(opStart, cur - opStart);
            if (op == "Tf") {
                if (!recentNums.empty()) {
                    double sz = std::abs(recentNums.back());
                    if (sz > 0.1) fontSize = sz;
                }
                recentNums.clear();
            } else if (op == "TL") {
                if (!recentNums.empty()) {
                    leading = std::abs(recentNums.back());
                }
                recentNums.clear();
            } else if (op == "Tm") {
                if (recentNums.size() >= 6) {
                    const size_t k = recentNums.size();
                    double b = recentNums[k - 5];
                    double d = recentNums[k - 3];
                    double e = recentNums[k - 2];
                    double f = recentNums[k - 1];
                    double sy = std::hypot(b, d);
                    if (sy > 0.05) matrixScaleY = sy;
                    handleMoveTo(e, f, true);
                }
                recentNums.clear();
            } else if (op == "Td" || op == "TD") {
                if (recentNums.size() >= 2) {
                    double tx = recentNums[recentNums.size() - 2];
                    double ty = recentNums[recentNums.size() - 1];
                    if (op == "TD") leading = std::abs(ty);
                    double scale = (matrixScaleY > 0.05) ? matrixScaleY : 1.0;
                    handleMoveTo(lineStartX + tx * scale, lineStartY + ty * scale, false);
                }
                recentNums.clear();
            } else if (op == "T*") {
                double step = (leading > 0.0) ? leading : (effFontSize() * 1.25);
                handleMoveTo(lineStartX, lineStartY - step, false);
                recentNums.clear();
            } else if (op == "'" || op == "\"") {
                double step = (leading > 0.0) ? leading : (effFontSize() * 1.25);
                handleMoveTo(lineStartX, lineStartY - step, false);
                if (!lastString.empty()) {
                    appendTextFragment(lastString);
                    lastString.clear();
                }
                recentNums.clear();
            } else if (op == "Tj" || op == "TJ") {
                if (!lastString.empty()) {
                    appendTextFragment(lastString);
                    lastString.clear();
                }
                recentNums.clear();
            } else {
                recentNums.clear();
            }
        }

        pos = et + 2;
    }

    return normalizePdfParagraphs(out);
}

std::string extractPdfInfoField(std::string_view rawPdf, std::string_view fieldKey) {
    size_t pos = 0;
    while ((pos = rawPdf.find(fieldKey, pos)) != std::string_view::npos) {
        size_t p = pos + fieldKey.size();
        while (p < rawPdf.size() && std::isspace(static_cast<unsigned char>(rawPdf[p]))) ++p;
        if (p < rawPdf.size() && rawPdf[p] == '(') {
            size_t sliceLen = std::min<size_t>(1024, rawPdf.size() - p);
            std::string slice(rawPdf.substr(p, sliceLen));
            size_t localPos = 0;
            std::string val = trimWhitespace(decodePdfLiteralString(slice, localPos));
            if (!val.empty()) return val;
        } else if (p < rawPdf.size() && rawPdf[p] == '<' && p + 1 < rawPdf.size() && rawPdf[p + 1] != '<') {
            size_t gt = rawPdf.find('>', p + 1);
            if (gt != std::string_view::npos && gt - p < 512) {
                std::string val = trimWhitespace(hexToUtf16OrUtf8(std::string(rawPdf.substr(p + 1, gt - p - 1))));
                if (!val.empty()) return val;
            }
        }
        pos += fieldKey.size();
    }
    return {};
}

// Finds the outermost << ... >> stream dictionary immediately preceding `streamPos`
// so nested sub-dictionaries (like /DecodeParms << ... >>) never hide /Subtype /Image or /FlateDecode.
std::string_view findPrecedingPdfDict(std::string_view raw, size_t streamPos) {
    size_t limit = (streamPos > 4096) ? (streamPos - 4096) : 0;
    size_t closePos = raw.rfind(">>", streamPos);
    if (closePos == std::string_view::npos || closePos < limit) {
        return {};
    }
    int depth = 0;
    size_t i = closePos + 2;
    while (i > limit) {
        --i;
        if (i > limit && raw[i] == '>' && raw[i - 1] == '>') {
            ++depth;
            --i;
        } else if (i > limit && raw[i] == '<' && raw[i - 1] == '<') {
            --depth;
            --i;
            if (depth <= 0) {
                return raw.substr(i, streamPos - i);
            }
        }
    }
    size_t fallback = raw.rfind("<<", streamPos);
    if (fallback != std::string_view::npos && fallback >= limit) {
        return raw.substr(fallback, streamPos - fallback);
    }
    return {};
}

ParsedBook parsePdf(const uint8_t *data, size_t size, const std::string &fallbackTitle) {
    ParsedBook result;
    result.detectedFormat = "pdf";
    result.title = fallbackTitle;

    std::string_view raw(reinterpret_cast<const char *>(data), size);

    std::string metaTitle = extractPdfInfoField(raw, "/Title");
    std::string metaAuthor = extractPdfInfoField(raw, "/Author");
    if (!metaTitle.empty()) result.title = sanitizeUtf8(metaTitle);
    if (!metaAuthor.empty()) result.author = sanitizeUtf8(metaAuthor);

    struct PdfStream {
        std::string decoded;
    };
    std::vector<PdfStream> streams;
    CMapTable globalCMap;
    bool hasTwoByteCodes = false;

    constexpr size_t kMaxTotalDecodedBytes = 24 * 1024 * 1024;
    constexpr size_t kMaxTextStreams = 3000;
    size_t totalDecodedBytes = 0;

    size_t pos = 0;
    while ((pos = raw.find("stream", pos)) != std::string_view::npos) {
        if (streams.size() >= kMaxTextStreams || totalDecodedBytes >= kMaxTotalDecodedBytes) {
            break;
        }
        // Make sure this is the PDF keyword "stream" followed by \r\n or \n
        if (pos > 0 && std::isalnum(static_cast<unsigned char>(raw[pos - 1]))) {
            pos += 6;
            continue;
        }
        size_t dataStart = pos + 6;
        if (dataStart < size && raw[dataStart] == '\r') ++dataStart;
        if (dataStart >= size || raw[dataStart] != '\n') {
            pos += 6;
            continue;
        }
        ++dataStart;

        size_t endStream = raw.find("endstream", dataStart);
        if (endStream == std::string_view::npos) break;

        size_t dataEnd = endStream;
        while (dataEnd > dataStart && (raw[dataEnd - 1] == '\n' || raw[dataEnd - 1] == '\r')) {
            --dataEnd;
        }

        // Locate full preceding outer dictionary << ... >>
        std::string_view dict = findPrecedingPdfDict(raw, pos);

        // Skip embedded images, font binaries, object streams, cross-reference streams, and XMP XML
        bool isImage = dict.find("/Subtype /Image") != std::string_view::npos ||
                       dict.find("/Subtype/Image") != std::string_view::npos ||
                       dict.find("/DCTDecode") != std::string_view::npos ||
                       dict.find("/JPXDecode") != std::string_view::npos ||
                       dict.find("/CCITTFaxDecode") != std::string_view::npos ||
                       dict.find("/JBIG2Decode") != std::string_view::npos;
        bool isFontBin = dict.find("/Length1") != std::string_view::npos ||
                         dict.find("/Subtype /Type1C") != std::string_view::npos ||
                         dict.find("/Subtype/Type1C") != std::string_view::npos ||
                         dict.find("/Subtype /CIDFontType0C") != std::string_view::npos ||
                         dict.find("/Subtype/CIDFontType0C") != std::string_view::npos ||
                         dict.find("/Subtype /OpenType") != std::string_view::npos;
        bool isStructuralBin = dict.find("/Type /ObjStm") != std::string_view::npos ||
                               dict.find("/Type/ObjStm") != std::string_view::npos ||
                               dict.find("/Type /XRef") != std::string_view::npos ||
                               dict.find("/Type/XRef") != std::string_view::npos ||
                               dict.find("/Subtype /XML") != std::string_view::npos ||
                               dict.find("/Subtype/XML") != std::string_view::npos;

        if (!isImage && !isFontBin && !isStructuralBin && dataEnd > dataStart && (dataEnd - dataStart) <= 8 * 1024 * 1024) {
            bool isFlate = dict.find("/FlateDecode") != std::string_view::npos ||
                           dict.find("/Fl ") != std::string_view::npos;
            std::string decoded;
            if (isFlate) {
                std::vector<uint8_t> inflated;
                if (inflateBuffer(data + dataStart, dataEnd - dataStart, MAX_WBITS, inflated) ||
                    inflateBuffer(data + dataStart, dataEnd - dataStart, -MAX_WBITS, inflated)) {
                    decoded.assign(reinterpret_cast<const char *>(inflated.data()), inflated.size());
                }
            } else if (dict.find("/Filter") == std::string_view::npos) {
                decoded.assign(reinterpret_cast<const char *>(data + dataStart), dataEnd - dataStart);
            }

            if (!decoded.empty()) {
                if (decoded.find("beginbfchar") != std::string::npos ||
                    decoded.find("beginbfrange") != std::string::npos) {
                    parseToUnicodeCMap(decoded, globalCMap, hasTwoByteCodes);
                } else if (decoded.find("BT") != std::string::npos &&
                           (decoded.find("Tj") != std::string::npos ||
                            decoded.find("TJ") != std::string::npos ||
                            decoded.find('\'') != std::string::npos)) {
                    totalDecodedBytes += decoded.size();
                    streams.push_back(PdfStream{std::move(decoded)});
                }
            }
        }
        pos = endStream + 9;
    }

    for (const auto &s : streams) {
        if (result.pages.size() >= kMaxExtractedPages) break;
        std::string pageText = trimWhitespace(extractTextFromPdfContentStream(s.decoded, globalCMap, hasTwoByteCodes));
        if (pageText.size() < 4) continue;
        auto subPages = EbookParser::paginateText(pageText);
        for (auto &pg : subPages) {
            if (result.pages.size() >= kMaxExtractedPages) break;
            if (!pg.empty()) {
                result.pages.push_back(std::move(pg));
            }
        }
    }

    if (result.pages.empty()) {
        result.errorMessage = "No embedded text layer was found in this PDF (it may contain scanned page images or DRM encryption).";
    }
    return result;
}

}  // namespace

// ============================================================================
// Public EbookParser Methods
// ============================================================================

std::string EbookParser::detectFormat(
    const uint8_t *data,
    size_t size,
    const std::string &filenameHint
) {
    // 1. Magic byte detection (most reliable, works even for opaque Android content:// URIs)
    if (data && size >= 5) {
        // PDF header can appear within first 4096 bytes
        size_t pdfProbe = std::min<size_t>(size, 4096);
        for (size_t i = 0; i + 5 <= pdfProbe; ++i) {
            if (std::memcmp(data + i, "%PDF-", 5) == 0) {
                return "pdf";
            }
        }
    }
    if (data && size >= 4 &&
        data[0] == 0x50 && data[1] == 0x4B &&
        ((data[2] == 0x03 && data[3] == 0x04) || (data[2] == 0x05 && data[3] == 0x06))) {
        return "epub";
    }
    if (data && size >= 68) {
        if (std::memcmp(data + 60, "BOOKMOBI", 8) == 0 ||
            std::memcmp(data + 60, "TEXtREAd", 8) == 0) {
            return "mobi";
        }
    }

    // 2. Fallback to filename/extension hint
    std::string low = toLowerAscii(percentDecode(filenameHint));
    size_t dot = low.rfind('.');
    if (dot != std::string::npos && dot + 1 < low.size()) {
        std::string ext = low.substr(dot + 1);
        // Strip trailing query/fragment characters if any
        for (size_t i = 0; i < ext.size(); ++i) {
            if (!std::isalnum(static_cast<unsigned char>(ext[i]))) {
                ext.resize(i);
                break;
            }
        }
        if (ext == "epub") return "epub";
        if (ext == "pdf") return "pdf";
        if (ext == "mobi" || ext == "prc" || ext == "azw" || ext == "azw3") return "mobi";
    }

    return {};
}

std::vector<uint8_t> EbookParser::decompressPalmDocLZ77(const uint8_t *src, size_t size) {
    std::vector<uint8_t> out;
    out.reserve(size * 2);
    size_t i = 0;
    while (i < size) {
        uint8_t b = src[i++];
        if (b == 0x00) {
            out.push_back(0x00);
        } else if (b >= 0x01 && b <= 0x08) {
            for (uint8_t k = 0; k < b && i < size; ++k) {
                out.push_back(src[i++]);
            }
        } else if (b <= 0x7F) {
            out.push_back(b);
        } else if (b >= 0xC0) {
            out.push_back(' ');
            out.push_back(static_cast<uint8_t>(b ^ 0x80));
        } else {
            // 0x80..0xBF: 2-byte LZ77 distance/length pair
            if (i >= size) break;
            uint8_t b2 = src[i++];
            uint16_t pair = static_cast<uint16_t>((static_cast<uint16_t>(b) << 8) | b2);
            size_t distance = (pair >> 3) & 0x07FFu;
            size_t length = (pair & 0x0007u) + 3;
            if (distance == 0 || distance > out.size()) continue;
            for (size_t k = 0; k < length; ++k) {
                out.push_back(out[out.size() - distance]);
            }
        }
    }
    return out;
}

std::string EbookParser::htmlToPlainText(const std::string &html) {
    std::string out;
    out.reserve(html.size());

    const size_t n = html.size();
    size_t i = 0;
    bool skipBlock = false;
    std::string skipEndTag;

    while (i < n) {
        if (html[i] == '<') {
            // Comment <!-- ... -->
            if (i + 3 < n && html[i + 1] == '!' && html[i + 2] == '-' && html[i + 3] == '-') {
                size_t cEnd = html.find("-->", i + 4);
                i = (cEnd == std::string::npos) ? n : cEnd + 3;
                continue;
            }
            size_t gt = html.find('>', i + 1);
            if (gt == std::string::npos) break;

            std::string rawTag = html.substr(i + 1, gt - i - 1);
            std::string low = toLowerAscii(trimWhitespace(rawTag));

            // Extract tag name (with optional leading '/')
            size_t nameEnd = 0;
            while (nameEnd < low.size() && !std::isspace(static_cast<unsigned char>(low[nameEnd])) && low[nameEnd] != '/') {
                ++nameEnd;
            }
            if (nameEnd == 0 && !low.empty() && low[0] == '/') {
                nameEnd = 1;
                while (nameEnd < low.size() && !std::isspace(static_cast<unsigned char>(low[nameEnd]))) {
                    ++nameEnd;
                }
            }
            std::string tagName = low.substr(0, nameEnd);

            if (skipBlock) {
                if (tagName == skipEndTag) {
                    skipBlock = false;
                    skipEndTag.clear();
                }
                i = gt + 1;
                continue;
            }

            if (tagName == "head" || tagName == "script" || tagName == "style" || tagName == "svg") {
                bool selfClosing = !low.empty() && low.back() == '/';
                if (!selfClosing) {
                    skipBlock = true;
                    skipEndTag = "/" + tagName;
                }
            } else if (tagName == "br" || tagName == "hr") {
                out.push_back('\n');
            } else if (tagName == "p" || tagName == "/p" ||
                       tagName == "div" || tagName == "/div" ||
                       tagName == "h1" || tagName == "/h1" ||
                       tagName == "h2" || tagName == "/h2" ||
                       tagName == "h3" || tagName == "/h3" ||
                       tagName == "h4" || tagName == "/h4" ||
                       tagName == "h5" || tagName == "/h5" ||
                       tagName == "h6" || tagName == "/h6" ||
                       tagName == "li" || tagName == "/li" ||
                       tagName == "blockquote" || tagName == "/blockquote" ||
                       tagName == "tr" || tagName == "/tr" ||
                       tagName == "mbp:pagebreak") {
                out += "\n\n";
            }
            i = gt + 1;
        } else {
            if (!skipBlock) {
                out.push_back(html[i]);
            }
            ++i;
        }
    }

    out = sanitizeUtf8(decodeHtmlEntities(out));

    // Collapse excessive spaces/blank lines while preserving clean paragraphs
    std::string cleaned;
    cleaned.reserve(out.size());
    std::stringstream ss(out);
    std::string line;
    int blankCount = 0;
    while (std::getline(ss, line)) {
        std::string collapsed;
        bool prevSpace = false;
        for (char c : line) {
            if (c == ' ' || c == '\t' || c == '\r') {
                if (!prevSpace && !collapsed.empty()) {
                    collapsed.push_back(' ');
                    prevSpace = true;
                }
            } else {
                collapsed.push_back(c);
                prevSpace = false;
            }
        }
        collapsed = trimWhitespace(collapsed);
        if (collapsed.empty()) {
            ++blankCount;
        } else {
            if (!cleaned.empty()) {
                cleaned += (blankCount > 0) ? "\n\n" : "\n";
            }
            cleaned += collapsed;
            blankCount = 0;
        }
    }
    return cleaned;
}

std::vector<std::string> EbookParser::paginateText(const std::string &text, size_t targetCharsPerPage) {
    std::vector<std::string> pages;
    std::string trimmed = trimWhitespace(text);
    if (trimmed.empty()) return pages;

    // Split into paragraphs
    std::vector<std::string> paragraphs;
    size_t pos = 0;
    while (pos < trimmed.size()) {
        size_t sep = trimmed.find("\n\n", pos);
        if (sep == std::string::npos) {
            std::string p = trimWhitespace(trimmed.substr(pos));
            if (!p.empty()) paragraphs.push_back(std::move(p));
            break;
        }
        std::string p = trimWhitespace(trimmed.substr(pos, sep - pos));
        if (!p.empty()) paragraphs.push_back(std::move(p));
        pos = sep + 2;
    }

    std::string current;
    auto flushCurrent = [&]() {
        std::string s = trimWhitespace(current);
        if (!s.empty()) pages.push_back(std::move(s));
        current.clear();
    };

    for (const auto &para : paragraphs) {
        if (para.size() > targetCharsPerPage) {
            if (!current.empty()) flushCurrent();
            size_t start = 0;
            while (start < para.size()) {
                size_t take = std::min(targetCharsPerPage, para.size() - start);
                if (start + take < para.size()) {
                    // Prefer breaking at sentence or word boundary (avoid splitting UTF-8 sequences)
                    size_t cut = para.rfind(' ', start + take);
                    if (cut != std::string::npos && cut > start + targetCharsPerPage / 2) {
                        take = cut - start;
                    } else {
                        while (take > 1 && (static_cast<uint8_t>(para[start + take]) & 0xC0) == 0x80) {
                            --take;
                        }
                    }
                }
                pages.push_back(trimWhitespace(para.substr(start, take)));
                start += take;
                while (start < para.size() && para[start] == ' ') ++start;
            }
            continue;
        }

        if (!current.empty() && current.size() + 2 + para.size() > targetCharsPerPage) {
            flushCurrent();
        }
        if (!current.empty()) current += "\n\n";
        current += para;
    }
    flushCurrent();
    return pages;
}

ParsedBook EbookParser::parseBytes(
    const uint8_t *data,
    size_t size,
    const std::string &formatHint,
    const std::string &fallbackTitle
) {
    ParsedBook result;
    result.title = fallbackTitle;
    if (!data || size == 0) {
        result.errorMessage = "The selected file is empty.";
        return result;
    }

    std::string fmt = detectFormat(data, size, formatHint.empty() ? std::string() : ("." + formatHint));
    if (fmt.empty()) fmt = toLowerAscii(formatHint);

    if (fmt == "epub") {
        return parseEpub(data, size, fallbackTitle);
    }
    if (fmt == "mobi" || fmt == "prc" || fmt == "azw" || fmt == "azw3") {
        return parseMobi(data, size, fallbackTitle);
    }
    if (fmt == "pdf") {
        return parsePdf(data, size, fallbackTitle);
    }

    result.errorMessage = "Unsupported file format. Please choose an EPUB, MOBI, or PDF ebook.";
    return result;
}

ParsedBook EbookParser::parseFile(
    const std::string &filePath,
    const std::string &formatHint,
    const std::string &fallbackTitle
) {
    ParsedBook result;
    result.title = fallbackTitle;

    std::ifstream ifs(filePath, std::ios::binary | std::ios::ate);
    if (!ifs.is_open()) {
        result.errorMessage = "Unable to open the book file from disk.";
        return result;
    }
    std::streamsize sz = ifs.tellg();
    if (sz <= 0) {
        result.errorMessage = "Book file is empty.";
        return result;
    }
    // Cap at 128 MB to prevent OOM on mobile devices
    if (sz > 128 * 1024 * 1024) {
        result.errorMessage = "Book file exceeds the 128 MB reading limit.";
        return result;
    }
    ifs.seekg(0, std::ios::beg);
    std::vector<uint8_t> buf(static_cast<size_t>(sz));
    if (!ifs.read(reinterpret_cast<char *>(buf.data()), sz)) {
        result.errorMessage = "Failed to read book bytes from storage.";
        return result;
    }

    return parseBytes(buf.data(), buf.size(), formatHint, fallbackTitle);
}

}  // namespace pustak
