/* Linhas da tabela "barbeiros" gravadas pelo painel (aba Equipe).
   Sem foto_url DE PROPÓSITO: a foto é trocada pelo envio de foto (do administrador ou do próprio profissional).
   Se esta lista a regravasse, o valor antigo carregado na tela desfaria uma troca feita enquanto ela estava aberta. */
export function montarLinhasEquipe(barbeiros) {
  return barbeiros.map((b, i) => ({
    id: b.id,
    nome: b.nome.trim(),
    funcao: (b.funcao || "").trim() || "Barbeiro",
    bio: (b.bio || "").trim(),
    especialidades: b.especialidades,
    dias: (b.dias || "").trim() || "Seg a sáb",
    ordem: i + 1,
    ativo: Boolean(b.ativo)
  }));
}
