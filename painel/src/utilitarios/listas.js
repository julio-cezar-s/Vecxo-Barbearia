/* Ajudas para listas editáveis (mover, criar identificadores). */

export function mover(lista, indice, passo) {
  const destino = indice + passo;
  if (destino < 0 || destino >= lista.length) return lista;
  const copia = [...lista];
  [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
  return copia;
}

export function slug(texto) {
  return String(texto || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "item";
}

export function idUnico(base, usados) {
  let id = slug(base);
  let n = 2;
  while (usados.has(id)) id = `${slug(base)}-${n++}`;
  return id;
}

/* Dá um id definitivo (a partir do nome) aos itens novos, marcados com _novo. */
export function fixarIds(lista, idsExistentes) {
  const usados = new Set([...idsExistentes, ...lista.filter((i) => !i._novo).map((i) => i.id)]);
  return lista.map((item) => {
    if (!item._novo) return item;
    const id = idUnico(item.nome, usados);
    usados.add(id);
    return { ...item, id };
  });
}
