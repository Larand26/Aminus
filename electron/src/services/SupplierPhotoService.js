/**
 * Baixa as fotos dos produtos direto da API de materiais da Grendene.
 *
 * URL: `getmaterial?n={referência}{código de cor}{posição}&d=IMAGEM_GRANDE_JPG`, com posição
 * de dois dígitos a partir de `00`. O código de cor precisa ir em MAIÚSCULAS (em minúsculas a
 * API responde 502). Posição inexistente volta 500 vazio ou 502 com HTML, então só vale como
 * foto a resposta que for de fato um JPEG.
 */

const BASE_URL = "https://api-uai.grendene.com.br/api/material/getmaterial";
const MAX_POSITIONS = 4;
const TIMEOUT_MS = 20000;
/** Nova tentativa só para falha de rede/timeout; 500/502 significa que a foto não existe. */
const NETWORK_RETRIES = 1;

const CODE_RE = /^[A-Za-z0-9]+$/;

/**
 * @typedef {Object} SupplierColorPhotos
 * @property {string} colorCode
 * @property {Array<string>} photos data URLs JPEG, na ordem das posições
 * @property {Array<string>} positions posições encontradas (`00`, `01`...)
 * @property {string} [error] falha de rede que impediu a busca de alguma posição
 */

const isJpeg = (buffer) =>
  buffer.length > 3 &&
  buffer[0] === 0xff &&
  buffer[1] === 0xd8 &&
  buffer[2] === 0xff;

class SupplierPhotoService {
  static buildUrl(manufacturerCode, colorCode, position) {
    const n = `${manufacturerCode}${colorCode}${position}`;
    return `${BASE_URL}?n=${encodeURIComponent(n)}&d=IMAGEM_GRANDE_JPG`;
  }

  /**
   * @returns {Promise<Buffer | null>} o JPEG, ou `null` quando a posição não existe
   */
  static async fetchPosition(manufacturerCode, colorCode, position) {
    const url = SupplierPhotoService.buildUrl(manufacturerCode, colorCode, position);

    for (let attempt = 0; ; attempt++) {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) return null;
        const buffer = Buffer.from(await response.arrayBuffer());
        return isJpeg(buffer) ? buffer : null;
      } catch (error) {
        if (attempt >= NETWORK_RETRIES) throw error;
      }
    }
  }

  /**
   * Tenta as posições `00` a `03` de cada cor. As cores são buscadas uma de cada vez e as
   * posições de uma cor em paralelo.
   * @param {{manufacturerCode: string, colorCodes: Array<string>}} args
   * @returns {Promise<{success: boolean, data?: Array<SupplierColorPhotos>, error?: string}>}
   */
  static async fetchPhotos({ manufacturerCode, colorCodes }) {
    const reference = String(manufacturerCode || "").trim();
    if (!CODE_RE.test(reference)) {
      return { success: false, error: "Referência inválida." };
    }
    if (!Array.isArray(colorCodes) || colorCodes.length === 0) {
      return { success: false, error: "Nenhuma cor informada." };
    }

    const positions = Array.from({ length: MAX_POSITIONS }, (_, i) =>
      String(i).padStart(2, "0"),
    );

    /** @type {Array<SupplierColorPhotos>} */
    const results = [];
    for (const rawColor of colorCodes) {
      const colorCode = String(rawColor || "").trim().toUpperCase();
      if (!CODE_RE.test(colorCode)) {
        results.push({
          colorCode,
          photos: [],
          positions: [],
          error: "Código de cor inválido.",
        });
        continue;
      }

      const settled = await Promise.allSettled(
        positions.map((position) =>
          SupplierPhotoService.fetchPosition(reference, colorCode, position),
        ),
      );

      const result = { colorCode, photos: [], positions: [] };
      settled.forEach((outcome, index) => {
        if (outcome.status === "fulfilled" && outcome.value) {
          result.photos.push(
            `data:image/jpeg;base64,${outcome.value.toString("base64")}`,
          );
          result.positions.push(positions[index]);
        } else if (outcome.status === "rejected") {
          result.error = `Falha de conexão com a Grendene (${outcome.reason?.message || "erro"}).`;
        }
      });
      results.push(result);
    }

    return { success: true, data: results };
  }
}

export default SupplierPhotoService;
