// Each 16px sprite has an ink silhouette, enamel fill and gilt detail.
const sprites = {
 desktop:['M1 1h14v11H9v1h3v2H4v-2h3v-1H1z','M2 2h12v8H2z','M4 5h1V4h3v1h3V4h1v4H9v1H7V8H4z'],
 mobile:['M4 0h8v1h1v14h-1v1H4v-1H3V1h1z','M4 2h8v11H4z','M7 14h2v1H7zM5 5h6v1H5zm0 2h6v1H5zm0 2h4v1H5z'],
 search:['M4 1h5v1h2v2h1v5h-1v1h1v1h1v1h2v3h-3v-2h-1v-1h-1v-1H9v1H4v-1H2V9H1V4h1V2h2z','M4 2h5v1h1v1h1v5h-1v1H9v1H4v-1H3V9H2V4h1V3h1z','M4 4h3v1H5v2H4zm8 8h1v1h1v1h-1v-1h-1z'],
 library:['M1 3h4V1h5v3h3v2h1v4h1v5H1z','M2 4h2v10H2zM6 2h3v12H6zM11 5h1v2h1v4h1v3h-2v-3h-1z','M2 5h2v1H2zm4-1h3v2H6zM6 12h3v1H6z'],
 shelf:['M0 1h16v14H0z','M1 2h14v5H1zm0 6h14v6H1z','M2 3h2v4H2zm3 1h2v3H5zm4-1h1v4H9zm2 0h2v4h-2zM3 9h1v5H3zm2 1h2v4H5zm4 1h4v1H9zm0 2h5v1H9z'],
 cards:['M1 4h3V1h11v11h-3v3H1z','M2 5h9v9H2zM5 2h9v9h-2V4H5z','M4 7h5v1H4zm0 3h3v1H4z'],
 reader:['M0 3h2V2h4v1h4V2h4v1h2v11H9v1H7v-1H0z','M1 4h1V3h4v1h1v9H6v-1H1zm8 0h1V3h4v1h1v8h-5v1H9z','M11 3h2v6h-1V8h-1zM2 6h4v1H2zm0 3h4v1H2z'],
 linguistics:['M0 2h12v3h4v9h-2v2h-2v-2H5v-3H4v1H3v1H2v-3H0z','M1 3h10v6H3v1H2V9H1zM6 10h6V6h3v7H6z','M3 5h6v1H3zm0 2h4v1H3z'],
 coverage:['M1 1h1v13h13v1H1zM3 7h3v6H3zm4-5h3v11H7zm4 3h3v8h-3z','M4 8h1v4H4zm8-2h1v6h-1z','M8 3h1v9H8z'],
 settings:['M6 1h4v2h2V2h2v3h-1v1h2v4h-2v1h1v3h-2v-1h-2v2H6v-2H4v1H2v-3h1v-1H1V6h2V5H2V2h2v1h2z','M6 4h4v1h1v1h1v4h-1v1h-1v1H6v-1H5v-1H4V6h1V5h1z','M7 6h2v1h1v2H9v1H7V9H6V7h1z']
};
export function sprite(key:keyof typeof sprites){
 const [ink,enamel,gold]=sprites[key];
 return `<svg class="pd-sprite" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${ink}"/><path fill="#438087" d="${enamel}"/><path fill="#ffda87" d="${gold}"/></svg>`;
}
