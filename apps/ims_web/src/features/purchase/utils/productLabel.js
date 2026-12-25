export function productLabel(product) {
    return [product.name, product.company, product.model].filter(Boolean).join(' · ');
}
