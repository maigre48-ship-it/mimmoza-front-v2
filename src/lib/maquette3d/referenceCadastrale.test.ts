import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { libelleReference, lireReferenceCadastrale, parametresApiCarto } from "./referenceCadastrale.ts";

describe("référence cadastrale saisie à la main", () => {
  it("IDU complet (14 caractères), avec ou sans espaces", () => {
    assert.deepEqual(lireReferenceCadastrale("64102000AB0123"), { insee: "64102", prefixe: "000", section: "AB", numero: "0123" });
    assert.deepEqual(lireReferenceCadastrale("64102 000 ab 0123"), { insee: "64102", prefixe: "000", section: "AB", numero: "0123" });
    assert.deepEqual(lireReferenceCadastrale("2A004 000 0B 0012"), { insee: "2A004", prefixe: "000", section: "0B", numero: "0012" });
  });
  it("INSEE + section + numéro, complétés", () => {
    assert.deepEqual(lireReferenceCadastrale("64102 AB 123"), { insee: "64102", prefixe: null, section: "AB", numero: "0123" });
    assert.deepEqual(lireReferenceCadastrale("64102-B-7"), { insee: "64102", prefixe: null, section: "0B", numero: "0007" });
    assert.deepEqual(lireReferenceCadastrale("64102 012 AC 45"), { insee: "64102", prefixe: "012", section: "AC", numero: "0045" });
  });
  it("section + numéro seuls : la commune viendra de l'adresse", () => {
    assert.deepEqual(lireReferenceCadastrale("AB 123"), { insee: null, prefixe: null, section: "AB", numero: "0123" });
    assert.deepEqual(lireReferenceCadastrale("b12"), { insee: null, prefixe: null, section: "0B", numero: "0012" });
  });
  it("saisies refusées", () => {
    for (const s of ["", "123", "rue de la paix", "64102", "AB", "64102 AB 12345"]) assert.equal(lireReferenceCadastrale(s), null, s);
  });
  it("paramètres API Carto : INSEE saisi, sinon celui de l'adresse, sinon rien", () => {
    assert.equal(parametresApiCarto(lireReferenceCadastrale("AB 123")!, "64102")!.toString(), "code_insee=64102&section=AB&numero=0123");
    assert.equal(parametresApiCarto(lireReferenceCadastrale("AB 123")!, null), null);
    assert.equal(parametresApiCarto(lireReferenceCadastrale("64102 012 AC 45")!, "75056")!.toString(), "code_insee=64102&section=AC&numero=0045&com_abs=012");
    assert.equal(libelleReference(lireReferenceCadastrale("64102000AB0123")!), "64102 AB 0123");
  });
});
