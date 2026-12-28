# Shelf Sweep

Compare physical stock with an eBay active listings export in your browser. Shelf Sweep flags missing scans, unexpected items and ambiguous labels for manual review. It never changes listings.

![Example stocktake](docs/preview.png)

## Try it in 30 seconds

1. Select **Code → Download ZIP** on GitHub and extract the whole folder.
2. Open **index.html** in a browser. No installation or server is required.
3. Select **Try sample**, then filter by **Review** to see why A-004 needs attention. Return to **All** and check **Count complete** to see pending items become unscanned.

For a second practice count with expected results, see [Shelf A](examples/README.md).

## Count a shelf

- **Label each unit** with a unique SKU such as `A-001`. Print the same value as readable text and, if using a scanner, encode it in the barcode. Match the eBay custom label exactly, including case and leading zeros.
- Select **Reset** after the sample, then **Choose CSV**. Use a fresh active listings export with **Custom label (SKU)** and **Available quantity**. Include **Item number** and **Title** to help identify listings.
- Enter a **SKU prefix** such as `A-` for one shelf or leave it blank for all stock. Listings outside the prefix are excluded from the results. Duplicate item numbers are checked across the entire file. Blank labels remain visible for review.
- Focus **Physical scans** and scan or paste one SKU per line. Configure the scanner to send Enter after each code. Surrounding whitespace is ignored.
- Check **Count complete** only when you have covered the entire scope.

## Read the results

| Status | Meaning |
| --- | --- |
| Matched | One scan matches a single-unit listing with no flagged issues. |
| Review | Check for missing or duplicate identifiers, variations, repeated scans or quantity issues. |
| Unknown | A code scanned once within scope has no listing in the file. |
| Outside | The scanned code falls outside the selected prefix. |
| Pending | No scan yet. The count is still open. |
| Unscanned | No scan was recorded when you marked the count complete. |

**Unscanned does not prove an item is missing.** Recheck the shelf, label and prefix, then verify recent sales and current listing details before making any changes. Shared SKUs and multi-unit listings require manual counting.

## Save your work

**Download CSV** saves `shelf-sweep-results.csv` with all result rows across filters and pages. It includes status, SKU, item number, title, quantity and reason. Import SKU and item number as text in spreadsheets to preserve leading zeros.

Processing stays in the browser tab. Reset or reload clears the session. Downloaded files remain on your device.

## Development

Run `node --test` from the project folder with a recent version of Node.js. No package installation is needed.

[MIT license](LICENSE)
