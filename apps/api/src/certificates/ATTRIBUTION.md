# Local certificate printing

The MIT-licensed woff2-encoder 2.0.0 package decodes local WOFF2 files into SFNT data in memory. Its package supplies the license notice.

The API uses PDFKit 0.21.0 and the development declarations from @types/pdfkit 0.17.7 under the MIT license. Their packages carry the notices. PDFKit shapes text through Fontkit 3.1.1, also under the MIT license, which the API uses itself to set the weight of the two variable fonts.

The following Fontsource packages provide locally loaded fonts under the SIL Open Font License 1.1. The license and copyright notice for each family are distributed in its package's LICENSE file. The API embeds only the glyphs used in the document.

| Package                           | Version | Use                  |
| --------------------------------- | ------- | -------------------- |
| @fontsource/inter                 | 6.0.0   | Body text and titles |
| @fontsource/noto-sans-devanagari  | 6.0.0   | Devanagari           |
| @fontsource/noto-sans-arabic      | 6.0.0   | Arabic               |
| @fontsource/noto-sans-hebrew      | 6.0.0   | Hebrew               |
| @fontsource/noto-sans-thai        | 6.0.0   | Thai                 |
| @fontsource/noto-sans-bengali     | 6.0.0   | Bengali              |
| @fontsource/noto-sans-tamil       | 6.0.0   | Tamil                |
| @fontsource-variable/noto-sans-sc | 6.0.0   | Simplified Chinese   |
| @fontsource-variable/noto-sans-kr | 6.0.0   | Korean               |
| @fontsource/noto-emoji            | 6.0.0   | Monochrome emoji     |

The renderer reads local files. No browser, hosted service, network font lookup or certificate recipient data leaves the server. Unsupported characters cause a rendering failure so a name is never silently replaced with missing-glyph symbols.
