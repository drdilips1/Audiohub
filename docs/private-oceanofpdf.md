# Private OceanofPDF integration

This integration is deliberately disabled in normal Audiohub builds. It is intended only for the owner's personal Android build.

## Enable it for a personal build

Create or edit the untracked `.env.local` file in the repository root and add:

```dotenv
VITE_OCEANPDF_PRIVATE=true
```

Then build and sync Android:

```bash
npm run android:sync
```

Open the Android project in Android Studio and install/build the personal APK as usual.

Do not add `.env.local` to Git. Leave the variable unset for normal/public builds; the OceanofPDF section will then remain hidden.

## Use it

1. Open Audiohub → Library → Ebooks.
2. Search for a title or author in the normal search field.
3. Under **Your OceanofPDF catalogue**, tap **Search OceanofPDF**.
4. The app opens OceanofPDF's WordPress search endpoint in its own Android WebView.
5. Complete any login or Cloudflare verification yourself.
6. When the JSON result page is visible, tap **Import results** in the browser toolbar.
7. Return to Audiohub and tap **Open** on a result to view its original book page.

The integration imports only search metadata and original OceanofPDF page URLs. It does not automate verification, export session cookies, or download books. OceanofPDF's form-based file delivery needs separate real-device testing before a supported in-app download flow can be added.
