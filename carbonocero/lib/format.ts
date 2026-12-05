export const nf = (n: number, d = 0) =>
  n.toLocaleString("es", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" } as Intl.NumberFormatOptions);
export const tco2 = (kg: number) => `${nf(kg / 1000, 1)} t`;
export const shortName = (name: string) =>
  name.split(/[(/,]| con /)[0].replace(/premezclado|estructural|de refuerzo/gi, "").replace(/\s+/g, " ").trim();
