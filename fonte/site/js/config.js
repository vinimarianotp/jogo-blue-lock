// config.js — endereço público desta página (preenchido depois de publicar),
// usado só pra montar o convite que vai pro grupo.
// No site, o convite é o próprio endereço; dentro do Claude, o link da página publicada.
export const LINK_DA_PAGINA = window.claude && window.claude.web ? location.origin + location.pathname : 'https://claude.ai/artifact/CCPFLfrjxugAwrnyvKiXnZ';
