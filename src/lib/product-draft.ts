export type ProductDraft = {
  sourceTable: "products" | "armacen"
  sku: string
  name: string
  category: string
  boxNumber?: string
  stock: number
  minStock: number
  buyPrice: number
  wholesalePrice: number
  sellPrice: number
  minimumSellPrice: number
  supplier: string
  capacity?: string
  imei?: string
  imageUrl?: string
  imageThumbnailUrl?: string
  imageFile?: File
}
