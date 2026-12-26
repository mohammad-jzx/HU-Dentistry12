# Staff and visitor guide

## Verify a document

Open the portal on the agreed university domain. Enter the whole printed ID or select Scan QR. Grant camera access or choose a photo. The browser decodes frames locally and submits only the certificate ID to the current verification site. Camera capture requires HTTPS or a trusted local development origin. If using a separate phone camera, check the destination domain. The Arabic control switches direction and language. Compare the holder, title, type and dates to the presented document. A genuine link can be copied. A pending, expired, revoked, replaced or missing result cannot confirm current validity. Contact the issuing faculty through an independently known channel if details differ.

## Prepare a certificate

1. Sign in on the dedicated admin subdomain (locally http://admin.localhost:5173/) with the assigned account and current authenticator code. The dashboard reflects stored records. Use All Certificates to search or export the current page if permitted.
2. Choose Upload certificates → One certificate. Drop one finished, unsigned, single-page PDF or ordinary 8-bit sRGB PNG/JPEG. Prefer PDF. Get a clean export from the designer if the file has signatures, forms, annotations, scripts or encryption. Keep the original with the designer.
3. Select Upload & position stamps. For individual files, no name, graduation year or other student data is required. The server assigns a unique verification ID using the registration year and generates the QR. After activation, anyone with the ID can see an image of the stamped document including all visible personal details. Review the content before approval. Older detailed records and spreadsheet batches retain their metadata.
4. Click the desired center of the QR code, then the desired center of the verification ID. Drag each independently. Place the transparent QR on an uncluttered light background with space around it. Select the QR and drag its corner to resize. Change the active tool to place either item again. Reset clears both positions. Preview is available after both are placed. For keyboard positioning, open Fine positioning and text style and enter coordinates for each item.
5. For a new layout, save a named preset here or upload an optional reference in Placement Presets. A reference uses a sample ID and nonvalid QR. It never becomes a certificate. Reuse a name to version a placement or change the name to make a copy. Archive superseded versions. Check the actual design even if dimensions match.
6. Select Preview. Confirm only after comparing the original and both overlays and checking any registered details. Submit for activation. Pending documents are available to approvers for review. If incorrect, leave unactivated and register a corrected document. Pending and issued metadata is locked.
7. An approver opens Pending Activations, reviews the original and actual server output and confirms activation. Use Activate all to approve all eligible results across pages after reviewing the search and count. Keep the page open until complete. Expired credentials and those requiring a different approver are excluded. Separate employees are required by default. Test the QR on the issued output and an actual print at the intended size. Download or copy from the record. The original remains separate. Image inputs produce lossless PNG plus an on-demand PDF wrapper.
8. For revocation, open the record and supply a private reason. For a correction to an active credential, register, review and activate the successor first. Check both holders and issuance dates before choosing Replace and entering the new code. Replacement and revocation are terminal. Date expiry starts at midnight UTC following the expiration date.

## Batch guide

### Stamp a group without a spreadsheet

Choose Upload certificates → Multiple certificates. Select 2–2,000 single-page PDFs or images with distinct filenames, or a single PDF containing one certificate per page. For a combined PDF the browser extracts each page and uploads it as an independent document. Never split a single multi-page credential this way. To resume, reselect the same source PDF. Put each design in a separate group. The system checks proportions, orientation and stamp bounds, but cannot detect text or signatures in the stamp area. Set both positions on the first certificate, preview, confirm the layout and select Yes, apply to all. This first certificate is included once. Each document gets a separate verification ID and QR link.

Keep the page open during upload. To resume, open the existing batch in Recent batches, reselect the files with unchanged names and confirm processing once nothing is missing. Previously received files are skipped. Stamping runs in the background. After review and activation, staff with file access can download the ZIP.

### Create from template

Use Create from template for certificates that still need recipient names. Select a blank one-page PDF or image. Upload a plain XLSX or CSV (up to 2 MB) or paste one name per line. Choose the column and check whether the first row contains headings. Review the names and count before generating. Blank names are skipped and duplicate names produce distinct certificates. The title is shown during public verification and is not printed over the design.

Click to place the name, QR and ID. Adjust the width and size of the name area, and preview different recipients including long names. The preview QR and ID are placeholders. Confirm the positions and generate up to 2,000 certificates. After approval each verification page shows the name and title. The batch ZIP contains individually coded files.

### Import recipient information with a spreadsheet

Save and test a preset first. Download the CSV header under Batches → Import with spreadsheet. Save UTF-8 CSV or a plain XLSX first sheet. Use exact lowercase column names from the template and English configured type names. Include filename with extension. Store dates as YYYY-MM-DD and identifiers as text. Avoid formulas, macros, links, hidden data and merged cells.

Use one completed document per row. The common title, issue date and type supply blank values. Upload the sheet, choose the preset and review matches. Upload the named files. Each must match exactly. Input order has no effect. Correct reported errors before continuing. For a bad manifest start another batch. For an interrupted upload select only missing files.

Review each linked original and confirm the common layout and recipient map. Confirm processing, then watch pending and failed counts. Retry unfinished work after resolving transient errors. An approver must review the stamped files before bulk activation. Each activation commits separately. Reopen and resume if interrupted. Download the ZIP and the CSV mapping once every entry is active. An expired or revoked member prevents a whole-batch export.

## Accounts and policy

Super administrators manage accounts, role grants, types, display zone and the approval rule. Hand each employee their enrollment secret through a protected channel separate from their password. Configure a standard time-based authenticator and dismiss the one-time secret. Removing access or changing an employee role invalidates their sessions. Keep a second named administrator for continuity. Review role changes and exports in Audit Logs. Sign out when finished by selecting the login with the exit icon.
