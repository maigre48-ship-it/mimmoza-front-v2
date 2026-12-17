// src/spaces/admin/lib/adminUsersLectureSeule.test.ts — node --test (npm test)
// =============================================================================
// ADMIN-UI-1 (17/12/2026) — depuis SECU-ADMIN-1 (appliquée en production le 17/12/2026), anon et authenticated n'ont
// plus INSERT / UPDATE / DELETE sur admin_users. Décision d'Albé : un administrateur ne peut ni ajouter, ni modifier,
// ni supprimer un autre administrateur depuis le site. Ce test lit le TEXTE de src/ (aucune base, aucun réseau) et
// vérifie qu'aucun fichier n'écrit plus dans admin_users : from("admin_users") suivi de insert / update / delete / upsert.
// =============================================================================
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const racine = process.cwd();

/** Écritures dans admin_users trouvées dans un texte : on suit la chaîne d'appels jusqu'au « ; » suivant. */
function ecrituresAdminUsers(texte: string): string[] {
  const trouvees: string[] = [];
  const re = /\.from\(\s*["'`]admin_users["'`]\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texte)) !== null) {
    const suite = texte.slice(m.index, m.index + 600);
    const fin = suite.indexOf(";");
    const chaine = fin >= 0 ? suite.slice(0, fin) : suite;
    const e = /\.\s*(insert|update|delete|upsert)\s*\(/.exec(chaine);
    if (e) trouvees.push(e[1]);
  }
  return trouvees;
}

function fichiersSource(d: string, acc: string[] = []): string[] {
  for (const n of readdirSync(d)) {
    if (n === "node_modules" || n.startsWith(".") || n.includes(".bak")) continue;
    const c = join(d, n);
    if (statSync(c).isDirectory()) fichiersSource(c, acc);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(n) && !/\.test\.(ts|tsx|js|mjs)$/.test(n)) acc.push(c);
  }
  return acc;
}

test("détecteur : repère les quatre écritures, ignore les lectures et la RPC admin_users_list", () => {
  assert.deepEqual(ecrituresAdminUsers(`await supabase.from("admin_users").update({ is_active: false }).eq("user_id", id);`), ["update"]);
  assert.deepEqual(ecrituresAdminUsers(`supabase\n  .from('admin_users')\n  .insert({ user_id })`), ["insert"]);
  assert.deepEqual(ecrituresAdminUsers("supabase.from(`admin_users`).delete().neq('id', '');"), ["delete"]);
  assert.deepEqual(ecrituresAdminUsers(`supabase.from( "admin_users" ).upsert(rows);`), ["upsert"]);
  assert.deepEqual(ecrituresAdminUsers(`supabase.from("admin_users").select("user_id").eq("user_id", id).maybeSingle();`), []);
  assert.deepEqual(ecrituresAdminUsers(`supabase.rpc("admin_users_list"); supabase.from("x").update({});`), []);
});

test("ADMIN-UI-1 : aucun fichier de src/ n'écrit plus dans admin_users (insert / update / delete / upsert)", () => {
  const fautifs: string[] = [];
  for (const f of fichiersSource(join(racine, "src"))) {
    const e = ecrituresAdminUsers(readFileSync(f, "utf8"));
    if (e.length) fautifs.push(`${relative(racine, f)} : ${e.join(", ")}`);
  }
  assert.deepEqual(fautifs, [], "écriture directe dans admin_users depuis le site (refusée en base depuis SECU-ADMIN-1)");
});

test("ADMIN-UI-1 : écran Utilisateurs sans bouton « Bloquer / Débloquer », mention « côté serveur », jetons MC-0b intacts", () => {
  const u = readFileSync(join(racine, "src", "spaces", "admin", "pages", "Utilisateurs.tsx"), "utf8");
  assert.doesNotMatch(u, /toggleUserBlock|ConfirmBlockModal|blockTarget|handleBlockConfirm/);
  assert.doesNotMatch(u, />\s*(Bloquer|Débloquer)\s*</);
  assert.match(u, /La gestion des administrateurs se fait côté serveur/);
  assert.match(u, /supabase\.rpc\("admin_users_list"\)/);
  assert.match(u, /supabase\.rpc\("admin_attribuer_jetons"/);
});

test("ADMIN-UI-1 : adminStorage.ts sans les fonctions mortes qui écrivaient dans admin_users", () => {
  const s = readFileSync(join(racine, "src", "spaces", "admin", "services", "adminStorage.ts"), "utf8");
  for (const f of ["resetAdminStorage", "saveAdminUsers", "updateAdminUserStatus", "addAdminUserTokens",
    "consumeAdminUserTokens", "updateAdminUserPlan", "convertQuoteToClient"]) {
    assert.doesNotMatch(s, new RegExp(`export async function ${f}\\(`), f);
  }
  // ce qu'utilisent Entreprises.tsx et Parametres.tsx reste exporté
  for (const f of ["initAdminStorage", "getAdminCompanies", "updateAdminCompanyStatus", "getAdminSettings", "saveAdminSettings"]) {
    assert.match(s, new RegExp(`export async function ${f}\\(`), f);
  }
});
