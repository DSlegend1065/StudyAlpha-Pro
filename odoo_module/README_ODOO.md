# Shifting Study Alpha Pro to Odoo

## Option A: Odoo.sh or Self-Hosted Odoo (Ready-Made Module Included)
A complete, pre-built Odoo addon module has already been generated for you at:
- Folder: `odoo_module/study_alpha_pro/`
- Archive: `odoo_module/study_alpha_pro.zip`

### Steps to Install in Odoo:
1. Copy the `study_alpha_pro/` folder into your Odoo `addons/` directory (or push it to your Odoo.sh repository).
2. Restart Odoo and enable **Developer Mode** in Odoo Settings.
3. Go to **Apps → Update Apps List → Search "Study Alpha Pro Portal" → Install**.
4. Open `https://your-odoo-domain.com/study/` in your browser.

To rebuild the module anytime after making code edits, run:
```bash
npm run build:odoo
```

---

## Option B: Odoo Online (`*.odoo.com` SaaS — No Custom Addons Allowed)
Odoo Online does not permit installing Python modules from zip files. Instead:
1. Run `npm run build` and deploy the `dist/` folder to Netlify (already configured via `netlify.toml`), Cloudflare Pages, or Firebase Hosting.
2. Open your Odoo Website → **Edit → Embed Code** and paste:
```html
<iframe
  src="https://your-deployed-url.netlify.app"
  style="width: 100%; height: 100vh; border: none; display: block;"
  allow="camera; microphone; fullscreen; autoplay"
></iframe>
```

---

## Important After-Deploy Step (Firebase & Google Classroom)
Add your Odoo domain (`your-odoo-domain.com`) to:
1. **Firebase Console** (`jovial-archive-442604-g0`) → **Authentication → Settings → Authorized domains**
2. **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client IDs → Authorized JavaScript origins**
