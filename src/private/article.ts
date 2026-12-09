// Parse in inert template content. Only freshly created formatting elements and
// text reach the live document. Resource URLs, CSS and attributes stay behind.
const formatting = new Set('a abbr article b bdi blockquote br caption cite code dd del div dl dt em h1 h2 h3 h4 h5 h6 hr i li mark ol p pre q rp rt ruby s section small span strong sub sup table tbody td th thead tr u ul wbr'.split(' '));
const discard = new Set('script style template noscript iframe object embed form textarea button select title audio video'.split(' '));

export function articleContent(html: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = html;
  const safe = document.createDocumentFragment();
  function copy(parent: ParentNode, output: ParentNode) {
    for (const node of parent.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        output.append(document.createTextNode(node.textContent ?? ''));
      } else if (node instanceof Element && node.namespaceURI === 'http://www.w3.org/1999/xhtml' && !discard.has(node.localName)) {
        if (formatting.has(node.localName)) {
          const element = document.createElement(node.localName === 'a' ? 'span' : node.localName);
          copy(node, element);
          output.append(element);
        } else copy(node, output);
      }
    }
  }
  copy(template.content, safe);
  return safe;
}
