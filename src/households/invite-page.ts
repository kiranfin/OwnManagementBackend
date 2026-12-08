import { APP_SCHEME, INVITE_LINK_PATH } from "./household-code";

/**
 * The page behind an invite link. Browsers and chat previews cannot open `ownmanagement://`, so the https link
 * lands here, tries to open the app and shows the code for people who still have to install it.
 * `code` is validated by the caller, so it is safe to put into the markup.
 */
export function renderInvitePage(code: string): string {
  const appLink = `${APP_SCHEME}://${INVITE_LINK_PATH}/${code}`;

  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Einladung zu OwnManagement</title>
<style>
body{font-family:system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#faf6ef;color:#2b2622}
main{max-width:22rem;padding:2rem;text-align:center}
.code{font-size:2.25rem;font-weight:700;letter-spacing:.3em;margin:1rem 0}
a.button{display:inline-block;padding:.9rem 1.5rem;border-radius:.75rem;background:#ec5b7e;color:#fff;font-weight:600;text-decoration:none}
p{line-height:1.5}
</style>
</head>
<body>
<main>
<h1>Du wurdest eingeladen</h1>
<p>Öffne die App, um dem Haushalt beizutreten.</p>
<a class="button" href="${appLink}">In der App öffnen</a>
<p>Noch keine App? Registriere dich zuerst und gib dann diesen Code ein:</p>
<div class="code">${code}</div>
</main>
<script>window.location.href = "${appLink}";</script>
</body>
</html>`;
}

export const INVALID_INVITE_PAGE = `<!doctype html>
<html lang="de">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Einladung ungültig</title></head>
<body style="font-family:system-ui,sans-serif;text-align:center;padding:3rem 1rem">
<h1>Einladung ungültig</h1>
<p>Dieser Link ist nicht vollständig. Bitte lass dir einen neuen schicken.</p>
</body>
</html>`;
