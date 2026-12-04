import { formatarFone } from "./formatar.js";

/* Monta o que a função salvar_negocio do banco recebe: os dados gerais já aparados e a lista FINAL de contatos
   (número só com dígitos, "como aparece" formatado quando vazio, principal só para WhatsApp, ordem pela posição). */
export function montarPayloadNegocio({ config, contatos }) {
  return {
    p_config: {
      email: config.email.trim(),
      instagram: config.instagram.trim(),
      endereco: config.endereco.trim(),
      referencia: config.referencia.trim(),
      fuso_horario: config.fuso_horario
    },
    p_contatos: contatos.map((c, i) => {
      const digitos = String(c.numero).replace(/\D/g, "");
      return {
        id: c.id,
        rotulo: c.rotulo.trim(),
        tipo: c.tipo,
        numero: digitos,
        exibicao: (c.exibicao || "").trim() || formatarFone(digitos),
        principal: c.tipo === "whatsapp" && Boolean(c.principal),
        ordem: i + 1
      };
    })
  };
}
