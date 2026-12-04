import Utils from "./Utils";

/**
 * Produto do banco `catalog` como chega do IPC `get-photos`.
 * @typedef {Object} CatalogProduct
 * @property {number} id_product
 * @property {string} manufacturer_code
 * @property {string} packing
 * @property {number} resale_price
 * @property {string} description
 * @property {number} id_color
 * @property {string} color_name
 * @property {string} color_code
 * @property {Array<{id_photo: number, url: string, position: number}>} photos
 */

/**
 * Cor encontrada para a referência pelo assistente de cadastro.
 * @typedef {Object} LookupColor
 * @property {string} key
 * @property {string} colorCode
 * @property {string} colorName
 * @property {number} erpCount quantos produtos do ERP têm essa cor (tamanhos/grades)
 * @property {CatalogProduct | null} catalogProduct produto do catálogo que já usa essa cor
 *
 * @typedef {Object} LookupResult
 * @property {string} manufacturerCode
 * @property {number} erpProductsCount
 * @property {Array<LookupColor>} colors
 * @property {string} erpDescription nome do produto no ERP, sem a cor, com o código de fabricante
 * @property {{description: string, resale_price: number, packing: string} | null} catalogInfo
 */

const normalizeText = (value) =>
  value == null ? "" : String(value).trim();

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Nome do produto no ERP sem a cor, com o código de fabricante no fim
 * (quando o nome ainda não traz o código).
 * @param {Object} row linha de `get-product-registrations`
 * @param {string} manufacturerCode
 */
const buildProductName = (row, manufacturerCode) => {
  let name = normalizeText(row.PROD_DESCRICAO);
  if (!name) return "";

  const colorName = normalizeText(row.COR_DESCRICAO);
  if (colorName) {
    name = name.replace(
      new RegExp(`(^|\\s)${escapeRegExp(colorName)}(?=\\s|$)`, "gi"),
      " ",
    );
  }
  // Limpa espaços duplos e separadores que sobram onde estava a cor.
  name = name
    .replace(/\s+/g, " ")
    .replace(/^[\s\-/|,]+|[\s\-/|,]+$/g, "")
    .trim();

  const hasCode = new RegExp(
    `(^|\\s)${escapeRegExp(manufacturerCode)}(?=\\s|$)`,
    "i",
  ).test(name);
  return hasCode ? name : `${name} ${manufacturerCode}`.trim();
};

class Photo {
  /**
   * Busca a referência no ERP (cadastro web) e no catálogo de fotos e devolve as cores
   * registradas, marcando as que já têm foto no catálogo.
   * @param {{token: string, manufacturerCode: string}} args
   * @returns {Promise<{success: boolean, data?: LookupResult, error?: string}>}
   */
  static async lookupManufacturer(args) {
    const { token } = args;
    const manufacturerCode = normalizeText(args.manufacturerCode);
    if (!manufacturerCode) {
      return { success: false, error: "Informe a referência." };
    }

    try {
      const [erpResponse, catalogResponse] = await Promise.all([
        window.api.getProductRegistrations({
          token,
          filters: { manufacturer: manufacturerCode },
        }),
        window.api.getPhotos({
          token,
          filters: { manufacturer: manufacturerCode },
        }),
      ]);

      if (!erpResponse?.success) {
        return {
          success: false,
          error: erpResponse?.error || "Erro ao consultar o ERP.",
        };
      }
      if (!catalogResponse?.success) {
        return {
          success: false,
          error: catalogResponse?.error || "Erro ao consultar o catálogo.",
        };
      }

      const erpRows = erpResponse.data || [];
      /** @type {Array<CatalogProduct>} */
      const catalogProducts = catalogResponse.data || [];

      /** @type {Map<string, LookupColor>} */
      const colors = new Map();
      for (const row of erpRows) {
        const colorCode = normalizeText(row.COD_COR);
        const colorName = normalizeText(row.COR_DESCRICAO);
        if (!colorCode && !colorName) continue;

        const key = `${colorCode.toUpperCase()}|${colorName.toUpperCase()}`;
        const existing = colors.get(key);
        if (existing) {
          existing.erpCount += 1;
          continue;
        }

        // Mesma regra do backend: conflita por código de cor ou por nome de cor.
        const catalogProduct =
          catalogProducts.find(
            (product) =>
              (colorCode && normalizeText(product.color_code) === colorCode) ||
              (colorName &&
                normalizeText(product.color_name).toUpperCase() ===
                  colorName.toUpperCase()),
          ) || null;

        colors.set(key, {
          key,
          colorCode,
          colorName,
          erpCount: 1,
          catalogProduct,
        });
      }

      const erpDescription =
        erpRows
          .map((row) => buildProductName(row, manufacturerCode))
          .find(Boolean) || "";

      const [firstCatalog] = catalogProducts;
      const catalogInfo = firstCatalog
        ? {
            description: firstCatalog.description || "",
            resale_price: firstCatalog.resale_price,
            packing: firstCatalog.packing || "",
          }
        : null;

      return {
        success: true,
        data: {
          manufacturerCode,
          erpProductsCount: erpRows.length,
          colors: [...colors.values()].sort((a, b) =>
            a.colorCode.localeCompare(b.colorCode, "pt-BR", { numeric: true }),
          ),
          erpDescription,
          catalogInfo,
        },
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /** @param {CatalogProduct} product */
  static getPhotoUrls(product) {
    return (product?.photos || [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((photo) => photo.url);
  }

  /** @returns {Promise<{success: boolean, data?: Array<CatalogProduct>, error?: string, message?: string}>} */
  static async getPhotos(args) {
    const { token, filters } = args;
    try {
      const response = await window.api.getPhotos({ token, filters });
      if (!response.success) return response;
      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while fetching products.",
      };
    }
  }

  /**
   * @param {{token: string, oldProduct: CatalogProduct, newProduct: Object}} args
   */
  static async updatePhoto(args) {
    const { token, oldProduct, newProduct } = args;
    try {
      const newData = {
        manufacturer_code: newProduct.manufacturer,
        packing: newProduct.packaging,
        resale_price: newProduct.resalePrice,
        description: newProduct.description,
        color_name: newProduct.colorName,
        color_code: newProduct.colorCode,
        photos: newProduct.photos || [],
        apply_eva: Boolean(newProduct.applyEva),
      };

      const fieldsEqual =
        newData.manufacturer_code === oldProduct.manufacturer_code &&
        newData.packing === oldProduct.packing &&
        String(newData.resale_price) === String(oldProduct.resale_price) &&
        newData.description === oldProduct.description &&
        newData.color_name === oldProduct.color_name &&
        newData.color_code === oldProduct.color_code;
      const photosEqual = Utils.arePhotoArraysEqual(
        Photo.getPhotoUrls(oldProduct),
        newData.photos,
      );

      if (fieldsEqual && photosEqual && !newData.apply_eva) {
        return {
          success: true,
          unchanged: true,
          message: "No changes detected. The product was not updated.",
        };
      }

      const response = await window.api.updatePhoto({
        token,
        id: oldProduct.id_product,
        newData,
      });

      if (!response.success) return response;
      return {
        success: true,
        data: response.data,
        message: "Product updated successfully.",
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while updating the product.",
      };
    }
  }

  /** @param {{token: string, products: Array<CatalogProduct>}} args */
  static async downloadPhoto(args) {
    const { token, products } = args;
    try {
      const response = await window.api.downloadPhoto({
        token,
        productIds: products.map((product) => product.id_product),
      });
      return response;
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while downloading photos.",
      };
    }
  }

  /** @param {{token: string, productId: number}} args */
  static async deletePhoto(args) {
    const { token, productId } = args;
    try {
      const response = await window.api.deletePhoto({
        token,
        productId,
      });
      return response;
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while deleting the photo.",
      };
    }
  }

  /**
   * Baixa da Grendene as fotos (posições 00 a 03) de cada cor da referência.
   * @param {{token: string, manufacturerCode: string, colorCodes: Array<string>}} args
   * @returns {Promise<{success: boolean, data?: Array<{colorCode: string, photos: Array<string>, positions: Array<string>, error?: string}>, error?: string}>}
   */
  static async fetchSupplierPhotos(args) {
    const { token, manufacturerCode, colorCodes } = args;
    try {
      return await window.api.fetchSupplierPhotos({
        token,
        manufacturerCode,
        colorCodes,
      });
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  static async createPhoto(args) {
    const { token, newPhotos } = args;
    try {
      const response = await window.api.createPhoto({
        token,
        newPhotos,
      });
      return response;
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: "An error occurred while creating the photos.",
      };
    }
  }
}
export default Photo;
