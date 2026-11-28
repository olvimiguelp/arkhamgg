"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  FilePlus2,
  HandCoins,
  Paperclip,
  PackagePlus,
  Pencil,
  Plus,
  Receipt,
  Search,
  ScanLine,
  Trash2,
  UploadCloud,
  UserRound,
} from "lucide-react"
import { useStore, type Product, type Purchase, type PurchaseItem, type Supplier } from "@/components/store-context"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { useToast } from "@/hooks/use-toast"
import { isValidPurchaseAttachment, uploadPurchaseAttachment } from "@/lib/purchase-attachments-storage"
import { ProductSearchSelect } from "@/components/product-search-select"
import { normalizeInventorySourceTable } from "@/lib/transaction-classification"
import type { ProductDraft } from "@/lib/product-draft"
import { uploadProductImageToStorage } from "@/lib/product-image-storage"
import AlmacenPage from "@/pages/almacen/page"
import ProductsPage from "@/pages/productos/page"

const money = (value: number) => `RD$ ${value.toLocaleString("es-DO", { minimumFractionDigits: 2 })}`
const formatDate = (value?: string) => (value ? new Date(value).toLocaleDateString("es-DO") : "—")

type PurchaseKind = "productos" | "proveedores" | "otros"
type StoredPurchaseKind = PurchaseKind | "piezas"
type Destination = "none" | "products" | "armacen"
type StatusFilter = "all" | "pendiente" | "parcial" | "pagado" | "vencida"

type Line = {
  id: string
  mode: "existing" | "new" | "gasto"
  productId: string
  name: string
  sku: string
  category: string
  boxNumber: string
  quantity: number
  unitPrice: number
  wholesalePrice: number
  sellPrice: number
  imei?: string
  minimumSellPrice?: number
  sourceTable?: ProductDraft["sourceTable"]
  supplier?: string
  minStock?: number
  capacity?: string
  imageUrl?: string
  imageThumbnailUrl?: string
  imageFile?: File
}

type PurchaseDraftState = {
  version: 1
  search: string
  filterSupplierId: string
  filterStatus: StatusFilter
  filterKind: "all" | PurchaseKind
  selectedSupplierId: string
  purchaseKind: PurchaseKind
  destination: Destination
  paymentType: "contado" | "credito"
  purchasePaymentMethod: "cash" | "transfer" | "card" | "other"
  purchaseLeavesCashDrawer: boolean
  dueDate: string
  supplierInvoiceNumber: string
  ncf: string
  includesItbis: boolean
  itbis: number
  latePenaltyPercent: number
  notes: string
  lines: Line[]
  sellerKind: "proveedor" | "cliente"
  sellerName: string
  sellerPhone: string
  sellerRnc: string
  purchaseDate: string
  purchaseProductSearch: string
  purchaseSearchAlmacenOnly: boolean
  activePurchaseTab: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

const isPurchaseDraftLine = (value: unknown): value is Line => {
  if (!isRecord(value)) return false
  return typeof value.id === "string" &&
    (value.mode === "existing" || value.mode === "new" || value.mode === "gasto") &&
    typeof value.productId === "string" &&
    typeof value.name === "string" &&
    typeof value.sku === "string" &&
    typeof value.category === "string" &&
    typeof value.boxNumber === "string" &&
    typeof value.quantity === "number" &&
    typeof value.unitPrice === "number" &&
    typeof value.wholesalePrice === "number" &&
    typeof value.sellPrice === "number"
}

const isPurchaseDraftState = (value: unknown): value is PurchaseDraftState => {
  if (!isRecord(value)) return false
  return value.version === 1 &&
    typeof value.search === "string" &&
    typeof value.filterSupplierId === "string" &&
    (value.filterStatus === "all" || value.filterStatus === "pendiente" || value.filterStatus === "parcial" || value.filterStatus === "pagado" || value.filterStatus === "vencida") &&
    (value.filterKind === "all" || value.filterKind === "productos" || value.filterKind === "proveedores" || value.filterKind === "otros") &&
    typeof value.selectedSupplierId === "string" &&
    (value.purchaseKind === "productos" || value.purchaseKind === "proveedores" || value.purchaseKind === "otros") &&
    (value.destination === "none" || value.destination === "products" || value.destination === "armacen") &&
    (value.paymentType === "contado" || value.paymentType === "credito") &&
    (value.purchasePaymentMethod === "cash" || value.purchasePaymentMethod === "transfer" || value.purchasePaymentMethod === "card" || value.purchasePaymentMethod === "other") &&
    typeof value.purchaseLeavesCashDrawer === "boolean" &&
    typeof value.dueDate === "string" &&
    typeof value.supplierInvoiceNumber === "string" &&
    typeof value.ncf === "string" &&
    typeof value.includesItbis === "boolean" &&
    typeof value.itbis === "number" &&
    typeof value.latePenaltyPercent === "number" &&
    typeof value.notes === "string" &&
    Array.isArray(value.lines) && value.lines.every(isPurchaseDraftLine) &&
    (value.sellerKind === "proveedor" || value.sellerKind === "cliente") &&
    typeof value.sellerName === "string" &&
    typeof value.sellerPhone === "string" &&
    typeof value.sellerRnc === "string" &&
    typeof value.purchaseDate === "string" &&
    typeof value.purchaseProductSearch === "string" &&
    typeof value.purchaseSearchAlmacenOnly === "boolean" &&
    (value.activePurchaseTab === "purchase" || value.activePurchaseTab === "invoices" || value.activePurchaseTab === "payments")
}

const getPurchaseDraftStorageKey = (userId: string) => `arkham:facturas:draft:v1:${userId}`

const emptyLine = (kind: PurchaseKind): Line => ({
  id: crypto.randomUUID(),
  mode: kind === "productos" ? "existing" : "gasto",
  productId: "",
  name: "",
  sku: "",
  category: "General",
  boxNumber: "",
  quantity: 1,
  unitPrice: 0,
  wholesalePrice: 0,
  sellPrice: 0,
  imei: "",
  minimumSellPrice: 0,
})

const kindLabel = (kind?: StoredPurchaseKind) =>
  kind === "otros" ? "Gasto general" : kind === "proveedores" || kind === "piezas" ? "Factura de proveedor" : "Compra para inventario"

const isOverdue = (purchase: Purchase) =>
  purchase.status !== "pagado" && Boolean(purchase.dueDate) && new Date(purchase.dueDate as string) < new Date()

const normalizeSellerSearch = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()

function SupplierSearchInput({
  suppliers,
  value,
  onValueChange,
  onSelect,
  placeholder,
}: {
  suppliers: Supplier[]
  value: string
  onValueChange: (value: string) => void
  onSelect: (supplier: Supplier) => void
  placeholder: string
}) {
  const [open, setOpen] = useState(false)
  const normalizedSearch = normalizeSellerSearch(value)
  const numericSearch = value.replace(/\D/g, "")
  const results = suppliers.filter((supplier) => {
    const searchableText = normalizeSellerSearch(`${supplier.name} ${supplier.rnc} ${supplier.phone} ${supplier.contact}`)
    const searchableNumbers = `${supplier.rnc} ${supplier.phone} ${supplier.contact}`.replace(/\D/g, "")
    return !normalizedSearch || searchableText.includes(normalizedSearch) ||
      (numericSearch.length > 0 && searchableNumbers.includes(numericSearch))
  }).slice(0, 10)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <Input
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            onValueChange(event.target.value)
            setOpen(true)
          }}
        />
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] p-0"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <Command shouldFilter={false}>
          <CommandList>
            <CommandEmpty>
              {normalizedSearch
                ? "No se encontró proveedor. Puedes continuar con el nombre escrito."
                : "No hay proveedores registrados."}
            </CommandEmpty>
            <CommandGroup>
              {results.map((supplier) => (
                <CommandItem
                  key={supplier.id}
                  value={supplier.id}
                  onSelect={() => {
                    onSelect(supplier)
                    setOpen(false)
                  }}
                  className="cursor-pointer py-3"
                >
                  <Building2 className="mr-3 h-4 w-4 shrink-0 text-primary" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{supplier.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {supplier.phone || supplier.contact || "Sin teléfono"}
                      {supplier.rnc ? ` · RNC ${supplier.rnc}` : ""}
                    </span>
                  </span>
                  <Badge variant="outline" className="ml-auto">Proveedor</Badge>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export default function FacturasPage() {
  const {
    suppliers,
    products,
    searchProducts,
    purchases,
    supplierPayments,
    addPurchase,
    updatePurchase,
    addSupplierPayment,
    addProduct,
    addSupplier,
    addExpense,
    calculateLateFee,
    employees,
    currentUser,
    setOnDialogOpen,
  } = useStore()
  const { toast } = useToast()

  const employeePermissions = employees.find((employee) => employee.email === currentUser?.email)?.permissions
  const canAdd = currentUser?.role === "admin" || Boolean(employeePermissions?.canAdd)
  const canEdit = currentUser?.role === "admin" || Boolean(employeePermissions?.canEdit)

  // ---------- Filtros del listado ----------
  const [search, setSearch] = useState("")
  const [filterSupplierId, setFilterSupplierId] = useState("all")
  const [filterStatus, setFilterStatus] = useState<StatusFilter>("all")
  const [filterKind, setFilterKind] = useState<"all" | PurchaseKind>("all")

  // ---------- Diálogo: nueva factura ----------
  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [selectedSupplierId, setSelectedSupplierId] = useState("")
  const [purchaseKind, setPurchaseKind] = useState<PurchaseKind>("productos")
  const [destination, setDestination] = useState<Destination>("none")
  const [paymentType, setPaymentType] = useState<"contado" | "credito">("contado")
  const [purchasePaymentMethod, setPurchasePaymentMethod] = useState<"cash" | "transfer" | "card" | "other">("cash")
  const [purchaseLeavesCashDrawer, setPurchaseLeavesCashDrawer] = useState(false)
  const [dueDate, setDueDate] = useState("")
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState("")
  const [ncf, setNcf] = useState("")
  const [includesItbis, setIncludesItbis] = useState(true)
  const [itbis, setItbis] = useState(0)
  const [latePenaltyPercent, setLatePenaltyPercent] = useState(0)
  const [notes, setNotes] = useState("")
  const [lines, setLines] = useState<Line[]>([emptyLine("productos")])
  const [savedProductTypes, setSavedProductTypes] = useState<string[]>([])
  const [sellerKind, setSellerKind] = useState<"proveedor" | "cliente">("proveedor")
  const [sellerName, setSellerName] = useState("")
  const [sellerPhone, setSellerPhone] = useState("")
  const [sellerRnc, setSellerRnc] = useState("")
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [purchaseProductSearch, setPurchaseProductSearch] = useState("")
  const [purchaseSearchAlmacenOnly, setPurchaseSearchAlmacenOnly] = useState(false)
  const [purchaseSearchResults, setPurchaseSearchResults] = useState<Product[]>([])
  const [activePurchaseTab, setActivePurchaseTab] = useState("purchase")
  const [productCreateDialog, setProductCreateDialog] = useState<"products" | "armacen" | null>(null)
  const [restoredDraftUserId, setRestoredDraftUserId] = useState<string | null>(null)

  // ---------- Diálogo: registrar abono ----------
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [paymentSupplierId, setPaymentSupplierId] = useState("")
  const [paymentPurchaseId, setPaymentPurchaseId] = useState("auto")
  const [paymentAmount, setPaymentAmount] = useState("")
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "transfer">("cash")
  const [paymentNote, setPaymentNote] = useState("")
  const [paymentFile, setPaymentFile] = useState<File | null>(null)

  // ---------- Diálogo: ver detalle / adjunto ----------
  const [detailPurchase, setDetailPurchase] = useState<Purchase | null>(null)
  const [editingPurchase, setEditingPurchase] = useState<Purchase | null>(null)
  const [editLines, setEditLines] = useState<Line[]>([])
  const [editDate, setEditDate] = useState("")
  const [editSupplierInvoiceNumber, setEditSupplierInvoiceNumber] = useState("")
  const [editNcf, setEditNcf] = useState("")
  const [editItbis, setEditItbis] = useState(0)
  const [editNotes, setEditNotes] = useState("")
  const [editSaving, setEditSaving] = useState(false)

  useEffect(() => {
    const userId = currentUser?.id
    if (!userId) return

    try {
      const savedDraft = localStorage.getItem(getPurchaseDraftStorageKey(userId))
      if (savedDraft) {
        const parsedDraft: unknown = JSON.parse(savedDraft)
        if (!isPurchaseDraftState(parsedDraft)) {
          throw new Error("El borrador guardado tiene un formato no válido.")
        }

        setSearch(parsedDraft.search)
        setFilterSupplierId(parsedDraft.filterSupplierId)
        setFilterStatus(parsedDraft.filterStatus)
        setFilterKind(parsedDraft.filterKind)
        setSelectedSupplierId(parsedDraft.selectedSupplierId)
        setPurchaseKind(parsedDraft.purchaseKind)
        setDestination(parsedDraft.destination)
        setPaymentType(parsedDraft.paymentType)
        setPurchasePaymentMethod(parsedDraft.purchasePaymentMethod)
        setPurchaseLeavesCashDrawer(parsedDraft.purchaseLeavesCashDrawer)
        setDueDate(parsedDraft.dueDate)
        setSupplierInvoiceNumber(parsedDraft.supplierInvoiceNumber)
        setNcf(parsedDraft.ncf)
        setIncludesItbis(parsedDraft.includesItbis)
        setItbis(parsedDraft.itbis)
        setLatePenaltyPercent(parsedDraft.latePenaltyPercent)
        setNotes(parsedDraft.notes)
        setLines(parsedDraft.lines)
        setSellerKind(parsedDraft.sellerKind)
        setSellerName(parsedDraft.sellerName)
        setSellerPhone(parsedDraft.sellerPhone)
        setSellerRnc(parsedDraft.sellerRnc)
        setPurchaseDate(parsedDraft.purchaseDate)
        setPurchaseProductSearch(parsedDraft.purchaseProductSearch)
        setPurchaseSearchAlmacenOnly(parsedDraft.purchaseSearchAlmacenOnly)
        setActivePurchaseTab(parsedDraft.activePurchaseTab)
      }
    } catch (error) {
      console.error("[Facturas] No se pudo restaurar el borrador:", error)
      toast({
        title: "No se pudo restaurar el borrador",
        description: error instanceof Error ? error.message : "Revisa el almacenamiento local de esta sesión.",
        variant: "destructive",
      })
    } finally {
      setRestoredDraftUserId(userId)
    }
  }, [currentUser?.id, toast])

  useEffect(() => {
    const userId = currentUser?.id
    if (!userId || restoredDraftUserId !== userId) return

    const persistedLines = lines.map((line) => {
      const persistedLine = { ...line }
      delete persistedLine.imageFile
      return persistedLine
    })
    const draft: PurchaseDraftState = {
      version: 1,
      search,
      filterSupplierId,
      filterStatus,
      filterKind,
      selectedSupplierId,
      purchaseKind,
      destination,
      paymentType,
      purchasePaymentMethod,
      purchaseLeavesCashDrawer,
      dueDate,
      supplierInvoiceNumber,
      ncf,
      includesItbis,
      itbis,
      latePenaltyPercent,
      notes,
      lines: persistedLines,
      sellerKind,
      sellerName,
      sellerPhone,
      sellerRnc,
      purchaseDate,
      purchaseProductSearch,
      purchaseSearchAlmacenOnly,
      activePurchaseTab,
    }

    try {
      localStorage.setItem(getPurchaseDraftStorageKey(userId), JSON.stringify(draft))
    } catch (error) {
      console.error("[Facturas] No se pudo guardar el borrador:", error)
      toast({
        title: "No se pudo guardar el borrador",
        description: error instanceof Error ? error.message : "Revisa el espacio disponible en el almacenamiento local.",
        variant: "destructive",
      })
    }
  }, [
    activePurchaseTab,
    currentUser?.id,
    destination,
    dueDate,
    filterKind,
    filterStatus,
    filterSupplierId,
    includesItbis,
    itbis,
    latePenaltyPercent,
    lines,
    ncf,
    notes,
    paymentType,
    purchaseDate,
    purchaseLeavesCashDrawer,
    purchasePaymentMethod,
    purchaseProductSearch,
    purchaseSearchAlmacenOnly,
    purchaseKind,
    restoredDraftUserId,
    search,
    selectedSupplierId,
    sellerKind,
    sellerName,
    sellerPhone,
    sellerRnc,
    supplierInvoiceNumber,
    toast,
  ])

  useEffect(() => {
    let cancelled = false
    const timeout = window.setTimeout(async () => {
      if (purchaseKind !== "productos") {
        setPurchaseSearchResults([])
        return
      }

      try {
        const source = purchaseSearchAlmacenOnly ? "armacen" : "products"
        const results = await searchProducts(purchaseProductSearch, source)
        if (!cancelled) setPurchaseSearchResults(results.slice(0, 12))
      } catch (error) {
        if (!cancelled) {
          setPurchaseSearchResults([])
          console.error("[Facturas] No se pudieron buscar productos:", error)
          toast({
            title: "No se pudieron cargar los productos",
            description: error instanceof Error ? error.message : "Intenta nuevamente.",
            variant: "destructive",
          })
        }
      }
    }, 200)

    return () => {
      cancelled = true
      window.clearTimeout(timeout)
    }
  }, [currentUser?.id, purchaseKind, purchaseProductSearch, purchaseSearchAlmacenOnly, searchProducts, toast])

  const selectedSupplier = suppliers.find((item) => item.id === selectedSupplierId)
  const paymentSupplier = suppliers.find((item) => item.id === paymentSupplierId)
  const availableProducts = products.filter((product) => {
    const source = normalizeInventorySourceTable(product.sourceTable) ?? "products"
    if (destination === "armacen") return source === "armacen"
    if (destination === "products") return source === "products"
    return true
  })
  const pendingPurchases = purchases
    .filter((purchase) => purchase.supplierId === paymentSupplierId && purchase.total - purchase.amountPaid > 0)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

  const subtotal = lines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0), 0)
  const total = subtotal + (includesItbis ? Math.max(0, Number(itbis) || 0) : 0)
  const effectivePaid = paymentType === "contado" ? total : 0
  const debtCreated = Math.max(0, total - effectivePaid)
  const purchaseLines = lines.filter((line) => line.productId || line.name.trim())
  const purchaseUnitCount = purchaseLines.reduce((sum, line) => sum + Math.max(0, Number(line.quantity) || 0), 0)
  const purchaseProfit = purchaseLines.reduce((sum, line) => sum + (Number(line.sellPrice || 0) - Number(line.unitPrice || 0)) * Number(line.quantity || 0), 0)
  const editSubtotal = editLines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0), 0)
  const editTotal = editSubtotal + Math.max(0, Number(editItbis) || 0)

  useEffect(() => {
    try {
      const storedTypes = JSON.parse(localStorage.getItem("arkham-product-types") || "[]")
      if (Array.isArray(storedTypes)) setSavedProductTypes(storedTypes.filter((item): item is string => typeof item === "string"))
    } catch {
      setSavedProductTypes([])
    }
  }, [])

  const saveProductType = (value: string) => {
    const productType = value.trim()
    if (!productType || productType.toLowerCase() === "general") return
    const nextTypes = [...savedProductTypes.filter((item) => item.toLowerCase() !== productType.toLowerCase()), productType].sort((a, b) => a.localeCompare(b, "es"))
    setSavedProductTypes(nextTypes)
    localStorage.setItem("arkham-product-types", JSON.stringify(nextTypes))
  }

  const selectPurchaseSupplier = (supplier: Supplier) => {
    setSelectedSupplierId(supplier.id)
    setSellerKind("proveedor")
    setSellerName(supplier.name)
    setSellerPhone(supplier.phone || supplier.contact || "")
    setSellerRnc(supplier.rnc || "")
    setLatePenaltyPercent(supplier.defaultLatePenaltyPercent ?? 0)
  }

  const updateSellerSearch = (value: string) => {
    setSellerName(value)
    const searchValue = normalizeSellerSearch(value)
    const searchNumber = value.replace(/\D/g, "")
    const exactSupplier = suppliers.find((supplier) => {
      const exactTextMatch = [supplier.name, supplier.rnc, supplier.phone, supplier.contact]
        .some((item) => normalizeSellerSearch(item || "") === searchValue && searchValue.length > 0)
      const exactNumberMatch = searchNumber.length > 0 &&
        [supplier.rnc, supplier.phone, supplier.contact]
          .some((item) => (item || "").replace(/\D/g, "") === searchNumber)
      return exactTextMatch || exactNumberMatch
    })
    if (exactSupplier) {
      selectPurchaseSupplier(exactSupplier)
    } else {
      setSelectedSupplierId("")
      setSellerPhone("")
      setSellerRnc("")
    }
  }

  const paymentPreview = useMemo(() => {
    const preferredId = paymentPurchaseId === "auto" ? undefined : paymentPurchaseId
    const preferred = preferredId ? pendingPurchases.find((purchase) => purchase.id === preferredId) : undefined
    const order = preferred
      ? [preferred, ...pendingPurchases.filter((purchase) => purchase.id !== preferred.id)]
      : pendingPurchases
    let remaining = Math.max(0, Number(paymentAmount) || 0)
    return order.flatMap((purchase) => {
      if (remaining <= 0) return []
      const applied = Math.min(remaining, Math.max(0, purchase.total - purchase.amountPaid))
      remaining -= applied
      return applied > 0 ? [{ purchase, applied }] : []
    })
  }, [paymentAmount, paymentPurchaseId, pendingPurchases])

  // ---------- Listado filtrado ----------
  const allPurchases = useMemo(
    () => [...purchases].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [purchases],
  )
  const filteredPurchases = allPurchases.filter((purchase) => {
    if (filterSupplierId !== "all" && purchase.supplierId !== filterSupplierId) return false
    if (filterStatus === "vencida" && !isOverdue(purchase)) return false
    if (filterStatus !== "all" && filterStatus !== "vencida" && purchase.status !== filterStatus) return false
    if (filterKind !== "all" && (purchase.purchaseKind === "piezas" ? "proveedores" : purchase.purchaseKind || "productos") !== filterKind) return false
    if (search.trim()) {
      const term = search.trim().toLowerCase()
      const haystack = `${purchase.invoiceNumber} ${purchase.supplierName} ${purchase.notes || ""}`.toLowerCase()
      if (!haystack.includes(term)) return false
    }
    return true
  })
  const filteredPayments = useMemo(
    () =>
      supplierPayments
        .filter((payment) => filterSupplierId === "all" || payment.supplierId === filterSupplierId)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [supplierPayments, filterSupplierId],
  )

  const totals = useMemo(
    () => ({
      purchased: filteredPurchases.reduce((sum, item) => sum + item.total, 0),
      pending: filteredPurchases.reduce((sum, item) => sum + Math.max(0, item.total - item.amountPaid), 0),
      paid: filteredPayments.reduce((sum, item) => sum + item.amount, 0),
    }),
    [filteredPurchases, filteredPayments],
  )

  // ---------- Helpers de formulario ----------
  const updateLine = (id: string, patch: Partial<Line>) =>
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)))

  const chooseExistingProduct = (lineId: string, productId: string) => {
    const product = products.find((item) => item.id === productId)
    if (!product) return
    updateLine(lineId, {
      productId,
      name: product.name,
      sku: product.sku,
      category: product.category,
      boxNumber: product.boxNumber || "",
      unitPrice: product.buyPrice,
      wholesalePrice: product.wholesalePrice,
      sellPrice: product.sellPrice,
      imei: product.imei || "",
      minimumSellPrice: product.minimumSellPrice || 0,
    })
  }

  const chooseEditProduct = (lineId: string, productId: string) => {
    const product = products.find((item) => item.id === productId)
    if (!product) return
    setEditLines((current) => current.map((line) => line.id === lineId
      ? {
          ...line,
          productId,
          name: product.name,
          sku: product.sku,
          category: product.category,
          unitPrice: product.buyPrice,
          wholesalePrice: product.wholesalePrice,
          sellPrice: product.sellPrice,
        }
      : line))
  }

  const openPurchaseEditor = (purchase: Purchase) => {
    setDetailPurchase(null)
    setEditingPurchase(purchase)
    setEditDate(new Date(purchase.date).toISOString().slice(0, 10))
    setEditSupplierInvoiceNumber(purchase.supplierInvoiceNumber || "")
    setEditNcf(purchase.ncf || "")
    setEditItbis(Number(purchase.itbis ?? purchase.tax) || 0)
    setEditNotes(purchase.notes || "")
    setEditLines(purchase.items.map((item) => {
      const product = products.find((entry) => entry.id === item.productId)
      return {
        id: item.id,
        mode: purchase.purchaseKind === "productos" ? "existing" : "gasto",
        productId: item.productId,
        name: item.productName,
        sku: product?.sku || "",
        category: product?.category || "General",
        boxNumber: product?.boxNumber || "",
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        wholesalePrice: product?.wholesalePrice || 0,
        sellPrice: item.sellPrice ?? product?.sellPrice ?? 0,
      }
    }))
  }

  const savePurchaseEdit = async () => {
    if (!editingPurchase) return

    const isInventoryPurchase = editingPurchase.purchaseKind === "productos" || !editingPurchase.purchaseKind
    const invalidLine = editLines.some((line) =>
      !line.name.trim() || line.quantity <= 0 || line.unitPrice < 0 || (isInventoryPurchase && !line.productId),
    )
    if (!editDate || editLines.length === 0 || invalidLine) {
      toast({ title: "Datos incompletos", description: "Revisa la fecha y todas las líneas de la factura.", variant: "destructive" })
      return
    }

    const items: PurchaseItem[] = editLines.map((line) => ({
      id: line.id,
      productId: isInventoryPurchase ? line.productId : line.productId || `gasto-${line.id}`,
      productName: line.name.trim(),
      quantity: Number(line.quantity),
      unitPrice: Number(line.unitPrice),
      sellPrice: isInventoryPurchase ? Number(line.sellPrice) : undefined,
      total: Number(line.quantity) * Number(line.unitPrice),
    }))
    const totalWithTax = editTotal

    if (totalWithTax < editingPurchase.amountPaid) {
      toast({ title: "El total no puede ser menor que lo abonado", description: "Los abonos existentes no se modifican desde esta pantalla.", variant: "destructive" })
      return
    }

    const status: Purchase["status"] = totalWithTax <= editingPurchase.amountPaid
      ? "pagado"
      : editingPurchase.amountPaid > 0 ? "parcial" : "pendiente"

    setEditSaving(true)
    try {
      await updatePurchase(editingPurchase.id, {
        date: new Date(`${editDate}T12:00:00`).toISOString(),
        supplierInvoiceNumber: editSupplierInvoiceNumber.trim(),
        ncf: editNcf.trim(),
        items,
        subtotal: editSubtotal,
        tax: editItbis,
        itbis: editItbis,
        total: totalWithTax,
        status,
        notes: editNotes.trim(),
      })
      toast({ title: "Factura actualizada" })
      setEditingPurchase(null)
    } catch (error) {
      toast({
        title: "No se pudo actualizar la factura",
        description: error instanceof Error ? error.message : "Revisa la conexión y vuelve a intentarlo.",
        variant: "destructive",
      })
    } finally {
      setEditSaving(false)
    }
  }

  const changeKind = (kind: PurchaseKind) => {
    setPurchaseKind(kind)
    setDestination("none")
    setLines([emptyLine(kind)])
  }

  const resetPurchaseEntry = () => {
    setSelectedSupplierId("")
    setPurchaseKind("productos")
    setDestination("none")
    setPaymentType("contado")
    setPurchasePaymentMethod("cash")
    setPurchaseLeavesCashDrawer(false)
    setDueDate("")
    setSupplierInvoiceNumber("")
    setNcf("")
    setIncludesItbis(true)
    setItbis(0)
    setLatePenaltyPercent(0)
    setNotes("")
    setLines([emptyLine("productos")])
    setSellerKind("proveedor")
    setSellerName("")
    setSellerPhone("")
    setSellerRnc("")
    setPurchaseDate(new Date().toISOString().slice(0, 10))
    setPurchaseProductSearch("")
    setPurchaseSearchAlmacenOnly(false)
    setActivePurchaseTab("purchase")
  }

  const openProductPageCreateDialog = useCallback(() => {
    setProductCreateDialog(purchaseSearchAlmacenOnly ? "armacen" : "products")
  }, [purchaseSearchAlmacenOnly])

  const addProductDraftToPurchase = (draft: ProductDraft) => {
    const newLine: Line = {
      ...emptyLine("productos"),
      mode: "new",
      name: draft.name,
      sku: draft.sku,
      category: draft.category,
      boxNumber: draft.boxNumber || "",
      quantity: Math.max(1, draft.stock),
      unitPrice: draft.buyPrice,
      wholesalePrice: draft.wholesalePrice,
      sellPrice: draft.sellPrice,
      imei: draft.imei || "",
      minimumSellPrice: draft.minimumSellPrice,
      sourceTable: draft.sourceTable,
      supplier: draft.supplier,
      minStock: draft.minStock,
      capacity: draft.capacity,
      imageUrl: draft.imageUrl,
      imageThumbnailUrl: draft.imageThumbnailUrl,
      imageFile: draft.imageFile,
    }

    setPurchaseKind("productos")
    setDestination(draft.sourceTable)
    setPurchaseSearchAlmacenOnly(draft.sourceTable === "armacen")
    setActivePurchaseTab("purchase")
    setLines((current) => {
      const currentLines = purchaseKind === "productos" ? current : [emptyLine("productos")]
      const firstEmpty = currentLines.find((line) => line.mode === "existing" && !line.productId)
      if (firstEmpty) return currentLines.map((line) => line.id === firstEmpty.id ? newLine : line)
      return [...currentLines, newLine]
    })
  }

  const openNewProductDialog = useCallback(() => {
    openProductPageCreateDialog()
  }, [openProductPageCreateDialog])

  const addSearchResultToPurchase = (productId: string) => {
    const product = products.find((item) => item.id === productId)
    if (!product) return
    setLines((current) => {
      const firstEmpty = current.find((line) => line.mode === "existing" && !line.productId)
      const nextLine: Line = {
        id: firstEmpty?.id || crypto.randomUUID(),
        mode: "existing",
        productId: product.id,
        name: product.name,
        sku: product.sku,
        category: product.category,
        boxNumber: product.boxNumber || "",
        quantity: firstEmpty?.quantity || 1,
        unitPrice: product.buyPrice,
        wholesalePrice: product.wholesalePrice,
        sellPrice: product.sellPrice,
        imei: product.imei || "",
        minimumSellPrice: product.minimumSellPrice || 0,
      }
      if (firstEmpty) return current.map((line) => line.id === firstEmpty.id ? nextLine : line)
      return [...current, nextLine]
    })
  }

  useEffect(() => {
    setOnDialogOpen?.(openNewProductDialog)
    return () => setOnDialogOpen?.(() => {})
  }, [setOnDialogOpen, openNewProductDialog])

  const openPaymentDialog = (supplierId?: string) => {
    if (!canAdd) {
      toast({ title: "Sin permiso", description: "Tu usuario no tiene permiso para registrar abonos.", variant: "destructive" })
      return
    }
    setPaymentSupplierId(supplierId || "")
    setPaymentPurchaseId("auto")
    setPaymentAmount("")
    setPaymentMethod("cash")
    setPaymentNote("")
    setPaymentFile(null)
    setPaymentOpen(true)
  }

  const saveInvoice = async () => {
    const linesInvalid = lines.some((line) => {
      if (purchaseKind === "productos") {
        return !line.name.trim() || line.quantity <= 0 || line.unitPrice < 0 || (line.mode === "existing" && !line.productId)
      }
      return !line.name.trim() || line.quantity <= 0 || line.unitPrice < 0
    })
    let purchaseSupplier = selectedSupplier
    if (!purchaseSupplier && sellerName.trim()) {
      const sellerSearchValue = normalizeSellerSearch(sellerName)
      const sellerNumber = sellerName.replace(/\D/g, "")
      purchaseSupplier = suppliers.find((supplier) => {
        const sameText = [supplier.name, supplier.rnc, supplier.phone, supplier.contact]
          .some((value) => normalizeSellerSearch(value || "") === sellerSearchValue)
        const sameNumber = sellerNumber.length > 0 &&
          [supplier.rnc, supplier.phone, supplier.contact]
            .some((value) => (value || "").replace(/\D/g, "") === sellerNumber)
        return sameText || sameNumber
      })
    }
    if (!purchaseSupplier && sellerName.trim()) {
      const temporaryId = `new-supplier-${crypto.randomUUID()}`
      purchaseSupplier = {
        id: temporaryId,
        name: sellerName.trim(),
        rnc: sellerRnc.trim(),
        razonSocial: "",
        tipoEmpresa: "",
        phone: sellerPhone.trim(),
        email: "",
        address: "",
        contact: sellerPhone.trim(),
        website: "",
        debt: 0,
        totalPurchases: 0,
      }
    }
    if (!purchaseSupplier || lines.length === 0 || linesInvalid) {
      toast({
        title: "Datos incompletos",
        description: "Selecciona el proveedor y completa todas las líneas de la factura.",
        variant: "destructive",
      })
      return
    }
    setSaving(true)
    try {
      if (purchaseSupplier && purchaseSupplier.id.startsWith("new-supplier-")) {
        purchaseSupplier = await addSupplier({
          name: purchaseSupplier.name,
          rnc: purchaseSupplier.rnc,
          razonSocial: purchaseSupplier.razonSocial,
          tipoEmpresa: purchaseSupplier.tipoEmpresa,
          phone: purchaseSupplier.phone,
          email: purchaseSupplier.email,
          address: purchaseSupplier.address,
          contact: purchaseSupplier.contact,
          debt: 0,
          totalPurchases: 0,
        })
      }
      const purchaseItems: PurchaseItem[] = []
      for (const line of lines) {
        if (purchaseKind === "productos" && line.mode === "new") {
          const temporaryId = `new-${line.id}`
          const sourceTable = line.sourceTable ?? (destination === "armacen" ? "armacen" : "products")
          let imageUrl = line.imageUrl
          let imageThumbnailUrl = line.imageThumbnailUrl
          if (line.imageFile) {
            const imageResult = await uploadProductImageToStorage(crypto.randomUUID(), line.imageFile)
            if (!imageResult.success || !imageResult.publicUrl || !imageResult.thumbnailUrl) {
              throw new Error(imageResult.error || "No se pudo subir la imagen del producto.")
            }
            imageUrl = imageResult.publicUrl
            imageThumbnailUrl = imageResult.thumbnailUrl
          }
          await addProduct({
            sourceTable,
            sku: line.sku.trim() || `COMP-${Date.now()}`,
            name: line.name.trim(),
            category: sourceTable === "armacen"
              ? line.sourceTable === "armacen" ? line.category.trim() || "Almacen" : "Almacen"
              : line.category.trim() || "General",
            boxNumber: sourceTable === "armacen" ? line.boxNumber.trim() || "1" : undefined,
            stock: line.quantity,
            minStock: line.minStock ?? 1,
            buyPrice: line.unitPrice,
            wholesalePrice: line.wholesalePrice || line.sellPrice,
            sellPrice: line.sellPrice || line.unitPrice,
            minimumSellPrice: line.minimumSellPrice || 0,
            capacity: line.capacity,
            imei: line.imei,
            imageUrl,
            imageThumbnailUrl,
            supplier: line.supplier || purchaseSupplier.id,
          })
          purchaseItems.push({
            id: line.id,
            productId: temporaryId,
            productName: line.name.trim(),
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            sellPrice: line.sellPrice || line.unitPrice,
            total: line.quantity * line.unitPrice,
          })
        } else if (purchaseKind === "productos") {
          purchaseItems.push({
            id: line.id,
            productId: line.productId,
            productName: line.name,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            sellPrice: line.sellPrice,
            total: line.quantity * line.unitPrice,
          })
        } else {
          // Piezas u otros gastos: no crean ni tocan productos de inventario.
          purchaseItems.push({
            id: line.id,
            productId: `gasto-${line.id}`,
            productName: line.name.trim(),
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            total: line.quantity * line.unitPrice,
          })
        }
      }

      const purchase = await addPurchase({
        supplierId: purchaseSupplier.id,
        supplierName: purchaseSupplier.name,
        items: purchaseItems,
        subtotal,
        tax: itbis,
        supplierInvoiceNumber: supplierInvoiceNumber.trim() || undefined,
        ncf: ncf.trim() || undefined,
        itbis,
        total,
        paymentType,
        paymentMethod: paymentType === "contado" ? purchasePaymentMethod : undefined,
        amountPaid: effectivePaid,
        dueDate: paymentType === "credito" ? dueDate || undefined : undefined,
        latePenaltyPercent,
        status: debtCreated <= 0 ? "pagado" : effectivePaid > 0 ? "parcial" : "pendiente",
        notes: notes || undefined,
        purchaseKind,
      })

      let cashExpenseError: unknown = null
      if (purchaseLeavesCashDrawer && purchasePaymentMethod === "cash" && effectivePaid > 0) {
        try {
          await addExpense({
            date: purchaseDate,
            description: `Compra ${purchase.invoiceNumber} a ${purchaseSupplier.name}`,
            amount: effectivePaid,
            category: "Compra de inventario",
            paymentMethod: "cash",
            userName: currentUser?.name || "Sistema",
            userId: currentUser?.id,
          })
        } catch (error) {
          cashExpenseError = error
        }
      }

      toast({
        title: cashExpenseError ? "Compra guardada; salida de caja pendiente" : "Factura registrada",
        description: cashExpenseError
          ? `${purchase.invoiceNumber} se guardó, pero no se pudo registrar la salida de efectivo. ${cashExpenseError instanceof Error ? cashExpenseError.message : ""}`
          : `${purchase.invoiceNumber} guardada. ${debtCreated > 0 ? `Deuda creada: ${money(debtCreated)}.` : "Pagada completa."}`,
        variant: cashExpenseError ? "destructive" : "default",
      })
      setInvoiceOpen(false)
      resetPurchaseEntry()
    } catch {
      toast({ title: "No se pudo registrar", description: "Revisa la conexión y vuelve a intentarlo.", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  const savePayment = async () => {
    const amount = Number(paymentAmount)
    if (!paymentSupplier || !paymentAmount.trim() || !Number.isFinite(amount) || amount <= 0 || amount > paymentSupplier.debt) {
      toast({ title: "Abono inválido", description: "El monto debe ser mayor que cero y no superar la deuda del proveedor.", variant: "destructive" })
      return
    }
    if (pendingPurchases.length === 0) {
      toast({ title: "No hay facturas pendientes", description: "Este proveedor no tiene facturas disponibles para aplicar el abono.", variant: "destructive" })
      return
    }
    setSaving(true)
    try {
      let attachmentUrl: string | undefined
      if (paymentFile) {
        const uploaded = await uploadPurchaseAttachment(paymentFile, "abonos")
        if (!uploaded.success) {
          toast({ title: "No se pudo adjuntar el comprobante", description: uploaded.error, variant: "destructive" })
          setSaving(false)
          return
        }
        attachmentUrl = uploaded.publicUrl
      }

      await addSupplierPayment({
        supplierId: paymentSupplier.id,
        purchaseId: paymentPurchaseId === "auto" ? undefined : paymentPurchaseId,
        amount,
        paymentMethod,
        note: paymentNote || undefined,
        attachmentUrl,
      })
      toast({
        title: "Abono registrado",
        description: `Saldo restante con ${paymentSupplier.name}: ${money(Math.max(0, paymentSupplier.debt - amount))}.`,
      })
      setPaymentOpen(false)
    } catch (error) {
      toast({
        title: "No se pudo registrar el abono",
        description: error instanceof Error ? error.message : "Revisa la conexión y vuelve a intentarlo.",
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const statusBadge = (purchase: Purchase) => {
    if (purchase.status === "pagado") return <Badge>Pagada</Badge>
    if (purchase.status === "parcial") return <Badge variant="secondary">Abonada</Badge>
    return <Badge variant="destructive">Pendiente</Badge>
  }

  return (
    <div className="space-y-4 px-2 pb-4 pt-2 sm:space-y-6 sm:px-4 sm:pb-6 sm:pt-4 lg:px-6 lg:pb-6 lg:pt-6">
      {activePurchaseTab !== "purchase" && <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardHeader><CardDescription>Total comprado</CardDescription><CardTitle>{money(totals.purchased)}</CardTitle></CardHeader></Card>
        <Card><CardHeader><CardDescription>Deuda pendiente</CardDescription><CardTitle>{money(totals.pending)}</CardTitle></CardHeader></Card>
        <Card><CardHeader><CardDescription>Abonos registrados</CardDescription><CardTitle>{money(totals.paid)}</CardTitle></CardHeader></Card>
      </div>}

      {activePurchaseTab !== "purchase" && <Card>
        <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Buscar por factura, proveedor o nota" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <Select value={filterSupplierId} onValueChange={setFilterSupplierId}>
            <SelectTrigger className="sm:w-56"><SelectValue placeholder="Proveedor" /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem value="all">Todos los proveedores</SelectItem>
              {suppliers.map((supplier) => <SelectItem key={supplier.id} value={supplier.id}>{supplier.name}</SelectItem>)}
            </SelectGroup></SelectContent>
          </Select>
          <Select value={filterStatus} onValueChange={(value: StatusFilter) => setFilterStatus(value)}>
            <SelectTrigger className="sm:w-44"><SelectValue placeholder="Estado" /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem value="all">Todos los estados</SelectItem>
              <SelectItem value="pendiente">Pendiente</SelectItem>
              <SelectItem value="parcial">Abonada</SelectItem>
              <SelectItem value="pagado">Pagada</SelectItem>
              <SelectItem value="vencida">Vencida</SelectItem>
            </SelectGroup></SelectContent>
          </Select>
          <Select value={filterKind} onValueChange={(value: "all" | PurchaseKind) => setFilterKind(value)}>
            <SelectTrigger className="sm:w-44"><SelectValue placeholder="Tipo" /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem value="all">Todos los tipos</SelectItem>
              <SelectItem value="productos">Compra para inventario</SelectItem>
              <SelectItem value="proveedores">Factura de proveedor</SelectItem>
              <SelectItem value="otros">Gasto general</SelectItem>
            </SelectGroup></SelectContent>
          </Select>
        </CardContent>
      </Card>}

      <Tabs value={activePurchaseTab} onValueChange={setActivePurchaseTab}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="purchase">Nueva compra</TabsTrigger>
            <TabsTrigger value="invoices">Historial de facturas</TabsTrigger>
            <TabsTrigger value="payments">Abonos</TabsTrigger>
          </TabsList>
          <Button
            type="button"
            size="sm"
            variant={purchaseSearchAlmacenOnly ? "default" : "outline"}
            aria-pressed={purchaseSearchAlmacenOnly}
            onClick={() => setPurchaseSearchAlmacenOnly((current) => !current)}
          >
            Almacén
          </Button>
        </div>

        <TabsContent value="purchase">
          <div className="space-y-4">
            <Card className="rounded-xl">
              <CardContent className="pt-5">
                <FieldLabel>¿Quién vende?</FieldLabel>
                <div className="mt-2 flex gap-2">
                  <Button type="button" variant={sellerKind === "proveedor" ? "secondary" : "outline"} onClick={() => setSellerKind("proveedor")}><Building2 data-icon="inline-start" /> Proveedor</Button>
                  <Button type="button" variant={sellerKind === "cliente" ? "secondary" : "outline"} onClick={() => setSellerKind("cliente")}><UserRound data-icon="inline-start" /> Cliente</Button>
                </div>
                <div className="mt-5 grid gap-4 md:grid-cols-3">
                  <Field>
                    <FieldLabel>Nombre</FieldLabel>
                    <SupplierSearchInput
                      suppliers={sellerKind === "proveedor" ? suppliers : []}
                      value={sellerName}
                      placeholder={sellerKind === "proveedor" ? "Buscar por nombre, RNC o teléfono..." : "Nombre del cliente"}
                      onValueChange={updateSellerSearch}
                      onSelect={selectPurchaseSupplier}
                    />
                  </Field>
                  <Field><FieldLabel>Teléfono</FieldLabel><Input placeholder="809-000-0000" value={sellerPhone} onChange={(event) => setSellerPhone(event.target.value)} /></Field>
                  <Field><FieldLabel>RNC o cédula</FieldLabel><Input placeholder="000-0000000-0" value={sellerRnc} onChange={(event) => setSellerRnc(event.target.value)} /></Field>
                </div>
                <div className="mt-4 grid gap-4 border-t pt-4 md:grid-cols-2">
                  <Field><FieldLabel>NCF del proveedor (opcional)</FieldLabel><Input placeholder="B0100000000" value={ncf} onChange={(event) => setNcf(event.target.value)} /></Field>
                  <Field><FieldLabel>Fecha de la factura</FieldLabel><Input type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} /></Field>
                </div>
              </CardContent>
            </Card>

            {purchaseKind === "productos" && (
              <Card>
                <CardHeader className="pb-3"><CardTitle className="text-base">Buscar productos</CardTitle></CardHeader>
                <CardContent>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input className="pl-9 pr-12" placeholder="Buscar por marca, modelo, color..." value={purchaseProductSearch} onChange={(event) => setPurchaseProductSearch(event.target.value)} />
                    <ScanLine className="pointer-events-none absolute right-3 top-2.5 h-5 w-5 text-muted-foreground" />
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={purchaseSearchAlmacenOnly ? "default" : "outline"}
                      aria-pressed={purchaseSearchAlmacenOnly}
                      onClick={() => setPurchaseSearchAlmacenOnly((current) => !current)}
                    >
                      Almacén
                    </Button>
                    {purchaseSearchAlmacenOnly && <span className="text-sm text-muted-foreground">Mostrando solo productos de almacén</span>}
                  </div>
                  <div className="mt-3 divide-y rounded-lg border">
                    {purchaseSearchResults.map((product) => (
                      <div key={product.id} className="flex items-center justify-between gap-3 px-3 py-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{product.name}</p>
                          <p className="truncate text-xs text-muted-foreground">{product.category || "General"} · stock {product.stock} · último costo {money(product.buyPrice)}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-sm font-medium">Venta {money(product.sellPrice)}</span>
                          <Button type="button" size="sm" onClick={() => addSearchResultToPurchase(product.id)}><Plus data-icon="inline-start" /> Agregar</Button>
                        </div>
                      </div>
                    ))}
                    {purchaseSearchResults.length === 0 && (
                      <div className="px-3 py-8 text-center text-sm text-muted-foreground">No se encontraron productos.</div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}

            <Card className="rounded-xl">
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-base">
                  Lista de compra <span className="font-normal text-muted-foreground">· {purchaseLines.length} producto{purchaseLines.length === 1 ? "" : "s"} · {purchaseUnitCount} unidad{purchaseUnitCount === 1 ? "" : "es"}</span>
                </CardTitle>
                {purchaseLines.length > 0 && (
                  <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setLines([emptyLine("productos")])}>
                    <Trash2 data-icon="inline-start" /> Vaciar
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>#</TableHead>
                        <TableHead>Producto</TableHead>
                        <TableHead>IMEI</TableHead>
                        <TableHead>Cant.</TableHead>
                        <TableHead>Costo</TableHead>
                        <TableHead>Venta</TableHead>
                        <TableHead>Mínimo</TableHead>
                        <TableHead>Ganancia</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {purchaseLines.map((line, index) => (
                        <TableRow key={line.id}>
                          <TableCell>{index + 1}</TableCell>
                          <TableCell className="min-w-48 font-medium">
                            {line.name}
                            {line.productId && <div className="text-xs font-normal text-muted-foreground">Se suma al stock actual</div>}
                          </TableCell>
                          <TableCell>{line.imei || "—"}</TableCell>
                          <TableCell><Input className="w-20" type="number" min="1" value={line.quantity} onChange={(event) => updateLine(line.id, { quantity: Math.max(1, Number(event.target.value) || 1) })} /></TableCell>
                          <TableCell><Input className="w-28" type="number" min="0" value={line.unitPrice} onChange={(event) => updateLine(line.id, { unitPrice: Math.max(0, Number(event.target.value) || 0) })} /></TableCell>
                          <TableCell><Input className="w-28" type="number" min="0" value={line.sellPrice} onChange={(event) => updateLine(line.id, { sellPrice: Math.max(0, Number(event.target.value) || 0) })} /></TableCell>
                          <TableCell><Input className="w-28" type="number" min="0" value={line.minimumSellPrice || ""} placeholder="—" onChange={(event) => updateLine(line.id, { minimumSellPrice: Math.max(0, Number(event.target.value) || 0) })} /></TableCell>
                          <TableCell className="font-medium text-green-600">{money((line.sellPrice - line.unitPrice) * line.quantity)}</TableCell>
                          <TableCell><Button variant="ghost" size="icon" onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))}><Trash2 /><span className="sr-only">Quitar producto</span></Button></TableCell>
                        </TableRow>
                      ))}
                      {purchaseLines.length === 0 && (
                        <TableRow><TableCell colSpan={9} className="h-20 text-center text-muted-foreground">Busca y agrega productos a la lista de compra.</TableCell></TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>

                <div className="grid gap-5 lg:grid-cols-2">
                  <Field>
                    <FieldLabel>Notas</FieldLabel>
                    <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Notas sobre esta compra..." className="min-h-24" />
                  </Field>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Subtotal (costo sin ITBIS)</span><span className="font-semibold text-foreground">{money(subtotal)}</span>
                    </div>
                    <div className="grid items-center gap-2 sm:grid-cols-[1fr_auto_8rem]">
                      <span className="text-muted-foreground">ITBIS de la factura</span>
                      <Button variant="outline" onClick={() => { setIncludesItbis(true); setItbis(Number((subtotal * 0.18).toFixed(2))) }}>Calcular 18 %</Button>
                      <Input aria-label="ITBIS de la factura" type="number" min="0" step="0.01" value={itbis} onChange={(event) => { setIncludesItbis(true); setItbis(Math.max(0, Number(event.target.value) || 0)) }} />
                    </div>
                    <div className="flex items-center justify-between border-t pt-3 text-lg font-semibold">
                      <span>Total de la factura</span><span>{money(total)}</span>
                    </div>
                    <div className="grid w-full max-w-sm grid-cols-2 gap-2">
                      <Button type="button" variant={paymentType === "contado" ? "default" : "outline"} className="h-10 w-full" aria-pressed={paymentType === "contado"} onClick={() => setPaymentType("contado")}>Contado</Button>
                      <Button type="button" variant={paymentType === "credito" ? "default" : "outline"} className="h-10 w-full" aria-pressed={paymentType === "credito"} onClick={() => { setPaymentType("credito"); setPurchaseLeavesCashDrawer(false) }}>Crédito</Button>
                    </div>
                    {paymentType === "contado" && (
                      <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4">
                        <Button type="button" variant={purchasePaymentMethod === "cash" ? "default" : "outline"} className="h-10 w-full px-3" aria-pressed={purchasePaymentMethod === "cash"} onClick={() => setPurchasePaymentMethod("cash")}>Efectivo</Button>
                        <Button type="button" variant={purchasePaymentMethod === "transfer" ? "default" : "outline"} className="h-10 w-full px-3" aria-pressed={purchasePaymentMethod === "transfer"} onClick={() => setPurchasePaymentMethod("transfer")}>Transferencia</Button>
                        <Button type="button" variant={purchasePaymentMethod === "card" ? "default" : "outline"} className="h-10 w-full px-3" aria-pressed={purchasePaymentMethod === "card"} onClick={() => setPurchasePaymentMethod("card")}>Tarjeta</Button>
                        <Button type="button" variant={purchasePaymentMethod === "other" ? "default" : "outline"} className="h-10 w-full px-3" aria-pressed={purchasePaymentMethod === "other"} onClick={() => setPurchasePaymentMethod("other")}>Otro</Button>
                      </div>
                    )}
                    {paymentType === "credito" && (
                      <Field>
                        <FieldLabel>Indica cuándo vence el crédito (opcional)</FieldLabel>
                        <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
                      </Field>
                    )}
                    {paymentType === "contado" && (
                      <div className="flex items-center justify-between rounded-xl border p-3">
                        <div>
                          <p className="font-medium">¿Sale de la caja de hoy?</p>
                          <p className="text-xs text-muted-foreground">
                            {purchaseLeavesCashDrawer
                              ? "Se resta del efectivo esperado del cierre de hoy."
                              : "No toca la caja (banco o dinero del dueño); queda registrado."}
                          </p>
                        </div>
                        <Switch checked={purchaseLeavesCashDrawer} onCheckedChange={setPurchaseLeavesCashDrawer} aria-label="Registrar salida de efectivo en el cierre de hoy" />
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="sticky bottom-0 z-10 flex flex-col gap-3 rounded-t-xl border bg-background/95 p-4 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-4">
                <span><strong>{purchaseUnitCount}</strong> unidad{purchaseUnitCount === 1 ? "" : "es"}</span>
                <span>Total <strong>{money(total)}</strong></span>
                <span>Ganancia <strong className="text-green-600">{money(purchaseProfit)}</strong></span>
                <span className="text-sm text-muted-foreground">{paymentType === "contado" ? "Contado" : `Crédito · pendiente ${money(debtCreated)}`}</span>
              </div>
              <Button onClick={saveInvoice} disabled={saving || purchaseLines.length === 0} className="sm:min-w-48">
                <PackagePlus data-icon="inline-start" /> {saving ? "Guardando..." : `Agregar ${purchaseUnitCount} unidad${purchaseUnitCount === 1 ? "" : "es"}`}
              </Button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="invoices">
          <Card>
            <CardHeader>
              <CardTitle>Historial de compras</CardTitle>
              <CardDescription>Todas las facturas registradas, de más reciente a más antigua.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Factura</TableHead>
                    <TableHead>Proveedor</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Pendiente</TableHead>
                    <TableHead className="text-center">Adjunto</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPurchases.map((purchase) => (
                    <TableRow key={purchase.id}>
                      <TableCell className="font-medium"><div>{purchase.invoiceNumber}</div><div className="text-xs text-muted-foreground">{purchase.supplierInvoiceNumber || "Sin número proveedor"}</div></TableCell>
                      <TableCell>{purchase.supplierName}</TableCell>
                      <TableCell>{formatDate(purchase.date)}</TableCell>
                      <TableCell><Badge variant="outline">{kindLabel(purchase.purchaseKind)}</Badge></TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          {statusBadge(purchase)}
                          {isOverdue(purchase) && (
                            <span className="flex items-center gap-1 text-xs text-red-500">
                              <AlertTriangle className="h-3 w-3" /> Vencida ({formatDate(purchase.dueDate)}) · mora {money(calculateLateFee(purchase))}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">{money(purchase.total)}</TableCell>
                      <TableCell className="text-right">{money(Math.max(0, purchase.total - purchase.amountPaid))}</TableCell>
                      <TableCell className="text-center">
                        {purchase.attachmentUrl ? (
                          <a href={purchase.attachmentUrl} target="_blank" rel="noreferrer" title="Ver factura adjunta">
                            <Paperclip className="mx-auto h-4 w-4 text-primary" />
                          </a>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" onClick={() => setDetailPurchase(purchase)}>Ver</Button>
                          {canEdit && (
                            <Button variant="ghost" size="icon" title="Editar factura" onClick={() => openPurchaseEditor(purchase)}>
                              <Pencil />
                              <span className="sr-only">Editar factura</span>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredPurchases.length === 0 && (
                    <TableRow><TableCell colSpan={9} className="h-24 text-center text-muted-foreground">No hay facturas registradas.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments">
          <Card>
            <CardHeader>
              <CardTitle>Historial de abonos</CardTitle>
              <CardDescription>Pagos a proveedores; un mismo abono puede repartirse entre varias facturas pendientes.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Proveedor</TableHead>
                    <TableHead>Factura relacionada</TableHead>
                    <TableHead className="text-right">Abono</TableHead>
                    <TableHead className="text-right">Saldo restante</TableHead>
                    <TableHead className="text-center">Comprobante</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPayments.map((payment) => {
                    const purchase = purchases.find((item) => item.id === payment.purchaseId)
                    return (
                      <TableRow key={payment.id}>
                        <TableCell>{formatDate(payment.date)}</TableCell>
                        <TableCell>{suppliers.find((item) => item.id === payment.supplierId)?.name || "Proveedor"}</TableCell>
                        <TableCell>{purchase?.invoiceNumber || "Abono general"}</TableCell>
                        <TableCell className="text-right">{money(payment.amount)}</TableCell>
                        <TableCell className="text-right font-medium">{money(payment.remainingDebt)}</TableCell>
                        <TableCell className="text-center">
                          {payment.attachmentUrl ? (
                            <a href={payment.attachmentUrl} target="_blank" rel="noreferrer" title="Ver comprobante">
                              <Paperclip className="mx-auto h-4 w-4 text-primary" />
                            </a>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                  {filteredPayments.length === 0 && (
                    <TableRow><TableCell colSpan={6} className="h-24 text-center text-muted-foreground">No hay abonos registrados.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ---------- Diálogo: nueva factura ---------- */}
      <Dialog open={invoiceOpen} onOpenChange={setInvoiceOpen}>
        <DialogContent className="max-h-[92vh] w-[95vw] max-w-[95vw] overflow-y-auto sm:w-[90vw] sm:max-w-[85vw] lg:max-w-5xl">
          <DialogHeader>
            <DialogTitle className="text-2xl">Compras</DialogTitle>
            <p className="text-sm text-muted-foreground">Prepara tu lista de productos y agrégalos al inventario de una vez.</p>
          </DialogHeader>

          <FieldGroup>
            <Card className="rounded-xl">
              <CardContent className="pt-5">
                <FieldLabel>¿Quién vende?</FieldLabel>
                <div className="mt-2 flex gap-2">
                  <Button type="button" variant={sellerKind === "proveedor" ? "secondary" : "outline"} onClick={() => setSellerKind("proveedor")}><Building2 data-icon="inline-start" /> Proveedor</Button>
                  <Button type="button" variant={sellerKind === "cliente" ? "secondary" : "outline"} onClick={() => setSellerKind("cliente")}><UserRound data-icon="inline-start" /> Cliente</Button>
                </div>
                <div className="mt-5 grid gap-4 md:grid-cols-3">
                  <Field>
                    <FieldLabel>Nombre</FieldLabel>
                    <SupplierSearchInput
                      suppliers={sellerKind === "proveedor" ? suppliers : []}
                      value={sellerName}
                      placeholder={sellerKind === "proveedor" ? "Buscar por nombre, RNC o teléfono..." : "Nombre del cliente"}
                      onValueChange={updateSellerSearch}
                      onSelect={selectPurchaseSupplier}
                    />
                  </Field>
                  <Field><FieldLabel>Teléfono</FieldLabel><Input placeholder="809-000-0000" value={sellerPhone} onChange={(event) => setSellerPhone(event.target.value)} /></Field>
                  <Field><FieldLabel>RNC o cédula</FieldLabel><Input placeholder="000-0000000-0" value={sellerRnc} onChange={(event) => setSellerRnc(event.target.value)} /></Field>
                </div>
                <div className="mt-4 grid gap-4 border-t pt-4 md:grid-cols-2">
                  <Field><FieldLabel>NCF del proveedor (opcional)</FieldLabel><Input placeholder="B0100000000" value={ncf} onChange={(event) => setNcf(event.target.value)} /></Field>
                  <Field><FieldLabel>Fecha de la factura</FieldLabel><div className="relative"><CalendarDays className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-9" type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} /></div></Field>
                </div>
              </CardContent>
            </Card>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field><FieldLabel>Tipo de compra</FieldLabel><Select value={purchaseKind} onValueChange={(value: PurchaseKind) => changeKind(value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem value="productos">Compra para inventario</SelectItem><SelectItem value="proveedores">Factura de proveedor</SelectItem><SelectItem value="otros">Gasto general</SelectItem></SelectGroup></SelectContent></Select></Field>
              <Field><FieldLabel>Condición</FieldLabel><Select value={paymentType} onValueChange={(value: "contado" | "credito") => { setPaymentType(value); if (value === "credito") setPurchaseLeavesCashDrawer(false) }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem value="contado">En efectivo</SelectItem><SelectItem value="credito">A crédito</SelectItem></SelectGroup></SelectContent></Select></Field>
              <Field><FieldLabel>N° de factura del proveedor</FieldLabel><Input value={supplierInvoiceNumber} onChange={(event) => setSupplierInvoiceNumber(event.target.value)} /></Field>
              <Field><FieldLabel>% de mora si vence</FieldLabel><Input type="number" min="0" value={latePenaltyPercent} onChange={(event) => setLatePenaltyPercent(Number(event.target.value))} /></Field>
            </div>
            {purchaseKind === "productos" && (
              <Field>
                <FieldLabel>Destino del inventario</FieldLabel>
                <Select value={destination} onValueChange={(value: Destination) => { setDestination(value); setLines([emptyLine("productos")]) }}>
                  <SelectTrigger className="md:w-64"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectGroup>
                    <SelectItem value="none">Ninguno</SelectItem>
                    <SelectItem value="products">Productos</SelectItem>
                    <SelectItem value="armacen">Almacén</SelectItem>
                  </SelectGroup></SelectContent>
                </Select>
              </Field>
            )}
          </FieldGroup>

          {purchaseKind === "productos" && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Buscar productos</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-9 pr-12"
                    placeholder="Buscar por marca, modelo, color..."
                    value={purchaseProductSearch}
                    onChange={(event) => setPurchaseProductSearch(event.target.value)}
                  />
                  <ScanLine className="pointer-events-none absolute right-3 top-2.5 h-5 w-5 text-muted-foreground" />
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={purchaseSearchAlmacenOnly ? "default" : "outline"}
                    aria-pressed={purchaseSearchAlmacenOnly}
                    onClick={() => setPurchaseSearchAlmacenOnly((current) => !current)}
                  >
                    Almacén
                  </Button>
                  {purchaseSearchAlmacenOnly && <span className="text-sm text-muted-foreground">Mostrando solo productos de almacén</span>}
                </div>
                {purchaseSearchResults.length > 0 && (
                  <div className="mt-3 divide-y rounded-lg border">
                    {purchaseSearchResults.map((product) => (
                      <div key={product.id} className="flex items-center justify-between gap-3 px-3 py-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{product.name}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            Repuesto · {product.category || "General"} · último costo {money(product.buyPrice)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-sm font-medium">Venta {money(product.sellPrice)}</span>
                          <Button type="button" variant="secondary" size="sm" onClick={() => addSearchResultToPurchase(product.id)}>
                            <Plus data-icon="inline-start" /> Agregar
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {purchaseSearchResults.length === 0 && (
                  <div className="mt-3 rounded-lg border px-3 py-8 text-center text-sm text-muted-foreground">
                    {purchaseSearchAlmacenOnly ? "No se encontraron productos de almacén." : "No se encontraron productos."}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold">{purchaseKind === "productos" ? "Productos comprados" : "Conceptos de la factura"}</h3>
                <p className="text-sm text-muted-foreground">
                  {purchaseKind === "productos" ? "Selecciona uno existente o crea uno nuevo." : "Describe cada concepto; no se crean productos de inventario."}
                </p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {purchaseKind === "productos" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={openProductPageCreateDialog}
                  >
                    <PackagePlus data-icon="inline-start" /> Nuevo producto
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => setLines((current) => [...current, emptyLine(purchaseKind)])}>
                  <Plus data-icon="inline-start" /> Agregar línea
                </Button>
              </div>
            </div>
            {lines.map((line, index) => (
              <Card key={line.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{purchaseKind === "productos" ? `Producto ${index + 1}` : `Concepto ${index + 1}`}</CardTitle>
                    <Button variant="ghost" size="icon" disabled={lines.length === 1} onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))}>
                      <Trash2 /><span className="sr-only">Eliminar línea</span>
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {purchaseKind === "productos" ? (
                    <div className="grid gap-4 md:grid-cols-4">
                      <div>
                        <Label>Tipo</Label>
                        <Select value={line.mode} onValueChange={(value: "existing" | "new") => updateLine(line.id, { mode: value, productId: "", name: "" })}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent><SelectGroup>
                            <SelectItem value="existing">Producto existente</SelectItem>
                            <SelectItem value="new">Producto nuevo</SelectItem>
                          </SelectGroup></SelectContent>
                        </Select>
                      </div>
                      {line.mode === "existing" ? (
                        <div className="md:col-span-2">
                          <Label>Producto</Label>
                          <ProductSearchSelect products={availableProducts} value={line.productId} onChange={(productId) => chooseExistingProduct(line.id, productId)} />
                        </div>
                      ) : (
                        <>
                          <div><Label>Nombre</Label><Input value={line.name} onChange={(event) => updateLine(line.id, { name: event.target.value })} /></div>
                          <div><Label>SKU</Label><Input value={line.sku} onChange={(event) => updateLine(line.id, { sku: event.target.value })} /></div>
                          <div>
                            <Label>Tipo de producto</Label>
                            <div className="flex gap-2">
                              <Input
                                list="saved-product-types"
                                placeholder="Tipo de producto"
                                value={line.category}
                                onChange={(event) => updateLine(line.id, { category: event.target.value })}
                              />
                              <Button type="button" variant="outline" size="icon" title="Guardar tipo para reutilizar" onClick={() => saveProductType(line.category)}>
                                <Plus className="h-4 w-4" />
                                <span className="sr-only">Guardar tipo de producto</span>
                              </Button>
                            </div>
                          </div>
                          <datalist id="saved-product-types">
                            {savedProductTypes.map((productType) => <option key={productType} value={productType} />)}
                          </datalist>
                        </>
                      )}
                      <div><Label>Cantidad</Label><Input type="number" min="1" value={line.quantity} onChange={(event) => updateLine(line.id, { quantity: Number(event.target.value) })} /></div>
                    </div>
                  ) : (
                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="md:col-span-2"><Label>Concepto / descripción</Label><Input placeholder="Concepto o descripción" value={line.name} onChange={(event) => updateLine(line.id, { name: event.target.value })} /></div>
                      <div><Label>Cantidad</Label><Input type="number" min="1" value={line.quantity} onChange={(event) => updateLine(line.id, { quantity: Number(event.target.value) })} /></div>
                    </div>
                  )}
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div><Label>Costo unitario</Label><Input type="number" min="0" value={line.unitPrice} onChange={(event) => updateLine(line.id, { unitPrice: Number(event.target.value) })} /></div>
                    {purchaseKind === "productos" && (
                      <>
                        <div><Label>Precio venta</Label><Input type="number" min="0" value={line.sellPrice} onChange={(event) => updateLine(line.id, { sellPrice: Number(event.target.value) })} /></div>
                        {line.mode === "new" && destination === "armacen" && <div><Label>Número de caja</Label><Input value={line.boxNumber} onChange={(event) => updateLine(line.id, { boxNumber: event.target.value })} /></div>}
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {paymentType === "credito" && (
            <Field>
              <FieldLabel>Indica cuándo vence el crédito (opcional)</FieldLabel>
              <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
            </Field>
          )}

          <div><Label>Notas</Label><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Detalles opcionales de la factura" /></div>

          <div className="w-full overflow-hidden rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2"><Receipt className="size-4" /><h4 className="text-sm font-medium tracking-tight">Resumen de factura</h4></div>
            <div className="mt-3 grid w-full gap-2 md:grid-cols-3">
              <div className="w-full rounded-lg border bg-muted/40 p-3 text-left"><p className="text-[10px] uppercase tracking-wide text-muted-foreground sm:text-xs">Subtotal + ITBIS</p><p className="mt-1 text-sm font-semibold text-foreground sm:text-base">{money(total)}</p></div>
              <div className="w-full rounded-lg border bg-muted/40 p-3 text-left"><p className="text-[10px] uppercase tracking-wide text-muted-foreground sm:text-xs">Pagado</p><p className="mt-1 text-sm font-semibold text-foreground sm:text-base">{money(effectivePaid)}</p></div>
              <div className="w-full rounded-lg border bg-muted/40 p-3 text-left"><p className="text-[10px] uppercase tracking-wide text-muted-foreground sm:text-xs">Quedará debiendo</p><p className="mt-1 text-sm font-semibold text-foreground sm:text-base">{money(debtCreated)}</p></div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setInvoiceOpen(false)}>Cancelar</Button>
            <Button onClick={saveInvoice} disabled={saving}><PackagePlus data-icon="inline-start" /> {saving ? "Guardando..." : "Registrar factura"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------- Diálogo: registrar abono ---------- */}
      <Dialog open={paymentOpen} onOpenChange={setPaymentOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Registrar abono a proveedor</DialogTitle>
            <DialogDescription>Registra un pago y aplícalo a las facturas pendientes del proveedor.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel>Proveedor</FieldLabel>
              <Select value={paymentSupplierId} onValueChange={(value) => { setPaymentSupplierId(value); setPaymentPurchaseId("auto") }}>
                <SelectTrigger><SelectValue placeholder="Seleccionar proveedor" /></SelectTrigger>
                <SelectContent><SelectGroup>
                  {suppliers.map((supplier) => <SelectItem key={supplier.id} value={supplier.id}>{supplier.name} · debe {money(supplier.debt)}</SelectItem>)}
                </SelectGroup></SelectContent>
              </Select>
            </Field>

            <div className="rounded-lg border bg-muted/30 p-3">
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">Factura a pagar</p>
                <p className="text-xs text-muted-foreground">Elige una factura específica o deja la opción automática: se reparte primero en las facturas más antiguas, como un estado de cuenta.</p>
              </div>
              <div className="mt-3">
                <Select value={paymentPurchaseId} onValueChange={setPaymentPurchaseId} disabled={pendingPurchases.length === 0}>
                  <SelectTrigger className="w-full"><SelectValue placeholder={pendingPurchases.length > 0 ? "Selecciona una factura" : "No hay facturas pendientes"} /></SelectTrigger>
                  <SelectContent><SelectGroup>
                    <SelectItem value="auto">Automático: factura(s) más antigua(s)</SelectItem>
                    {pendingPurchases.map((purchase) => (
                      <SelectItem key={purchase.id} value={purchase.id}>
                        {purchase.invoiceNumber} · {formatDate(purchase.date)} · pendiente {money(purchase.total - purchase.amountPaid)}
                      </SelectItem>
                    ))}
                  </SelectGroup></SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field><FieldLabel>Monto del abono</FieldLabel><Input type="number" min="0" max={paymentSupplier?.debt || 0} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /></Field>
              <Field>
                <FieldLabel>Método</FieldLabel>
                <Select value={paymentMethod} onValueChange={(value: "cash" | "card" | "transfer") => setPaymentMethod(value)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectGroup>
                    <SelectItem value="cash">Efectivo</SelectItem>
                    <SelectItem value="card">Tarjeta</SelectItem>
                    <SelectItem value="transfer">Transferencia</SelectItem>
                  </SelectGroup></SelectContent>
                </Select>
              </Field>
            </div>

            <Field><FieldLabel>Nota</FieldLabel><Textarea value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} /></Field>

            <div className="space-y-2">
              <Label className="flex items-center gap-1"><UploadCloud className="h-4 w-4" /> Comprobante de pago (opcional)</Label>
              <Input
                type="file"
                accept="application/pdf,image/*"
                capture="environment"
                onChange={(event) => {
                  const file = event.target.files?.[0] || null
                  if (file && !isValidPurchaseAttachment(file)) {
                    toast({ title: "Archivo no válido", description: "Solo se permiten PDF o imágenes.", variant: "destructive" })
                    event.target.value = ""
                    setPaymentFile(null)
                    return
                  }
                  setPaymentFile(file)
                }}
              />
              {paymentFile && <p className="text-xs text-muted-foreground">Seleccionado: {paymentFile.name}</p>}
            </div>
          </FieldGroup>

          {paymentSupplier && (
            <div className="flex flex-col gap-3">
              <div className="grid gap-3 md:grid-cols-3">
                <Card><CardContent className="p-3"><p className="text-[10px] uppercase tracking-wide text-muted-foreground">Deuda anterior</p><p className="mt-1 text-sm font-semibold text-foreground">{money(paymentSupplier.debt)}</p></CardContent></Card>
                <Card><CardContent className="p-3"><p className="text-[10px] uppercase tracking-wide text-muted-foreground">Abono</p><p className="mt-1 text-sm font-semibold text-foreground">{money(Number(paymentAmount) || 0)}</p></CardContent></Card>
                <Card><CardContent className="p-3"><p className="text-[10px] uppercase tracking-wide text-muted-foreground">Restante</p><p className="mt-1 text-sm font-semibold text-foreground">{money(Math.max(0, paymentSupplier.debt - (Number(paymentAmount) || 0)))}</p></CardContent></Card>
              </div>
              {paymentPreview.length > 0 && (
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Distribución entre facturas</p>
                  <div className="mt-2 flex flex-col gap-1 text-sm">
                    {paymentPreview.map(({ purchase, applied }) => <span key={purchase.id}>{purchase.invoiceNumber}: {money(applied)}</span>)}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setPaymentOpen(false)}>Cancelar</Button>
            <Button onClick={savePayment} disabled={saving}><HandCoins data-icon="inline-start" /> {saving ? "Guardando..." : "Registrar abono"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingPurchase)} onOpenChange={(open) => !open && setEditingPurchase(null)}>
        <DialogContent className="max-h-[92vh] w-[95vw] max-w-[95vw] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Editar factura {editingPurchase?.invoiceNumber}</DialogTitle>
          </DialogHeader>
          {editingPurchase && (
            <div className="flex flex-col gap-5">
              <p className="text-sm text-muted-foreground">Proveedor: {editingPurchase.supplierName}. Los abonos registrados no se modifican.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field><FieldLabel>Fecha</FieldLabel><Input type="date" value={editDate} onChange={(event) => setEditDate(event.target.value)} /></Field>
                <Field><FieldLabel>N° de factura del proveedor</FieldLabel><Input value={editSupplierInvoiceNumber} onChange={(event) => setEditSupplierInvoiceNumber(event.target.value)} /></Field>
                <Field><FieldLabel>NCF</FieldLabel><Input value={editNcf} onChange={(event) => setEditNcf(event.target.value)} /></Field>
                <Field><FieldLabel>ITBIS</FieldLabel><Input type="number" min="0" value={editItbis} onChange={(event) => setEditItbis(Number(event.target.value))} /></Field>
              </div>

              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">Líneas de la factura</h3>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEditLines((current) => [...current, emptyLine(editingPurchase.purchaseKind === "productos" || !editingPurchase.purchaseKind ? "productos" : "otros")])}
                >
                  <Plus data-icon="inline-start" /> Agregar línea
                </Button>
              </div>

              {editLines.map((line, index) => {
                const isInventoryPurchase = editingPurchase.purchaseKind === "productos" || !editingPurchase.purchaseKind
                return (
                  <Card key={line.id}>
                    <CardContent className="flex flex-col gap-4 p-4">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium">Línea {index + 1}</p>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Eliminar línea"
                          disabled={editLines.length === 1}
                          onClick={() => setEditLines((current) => current.filter((item) => item.id !== line.id))}
                        >
                          <Trash2 />
                          <span className="sr-only">Eliminar línea</span>
                        </Button>
                      </div>
                      {isInventoryPurchase ? (
                        <div>
                          <Label>Producto</Label>
                          <ProductSearchSelect products={products} value={line.productId} onChange={(productId) => chooseEditProduct(line.id, productId)} />
                        </div>
                      ) : (
                        <div>
                          <Label>Concepto</Label>
                          <Input value={line.name} onChange={(event) => setEditLines((current) => current.map((item) => item.id === line.id ? { ...item, name: event.target.value } : item))} />
                        </div>
                      )}
                      <div className={`grid gap-4 ${isInventoryPurchase ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
                        <Field><FieldLabel>Cantidad</FieldLabel><Input type="number" min="1" value={line.quantity} onChange={(event) => setEditLines((current) => current.map((item) => item.id === line.id ? { ...item, quantity: Number(event.target.value) } : item))} /></Field>
                        <Field><FieldLabel>Costo unitario</FieldLabel><Input type="number" min="0" value={line.unitPrice} onChange={(event) => setEditLines((current) => current.map((item) => item.id === line.id ? { ...item, unitPrice: Number(event.target.value) } : item))} /></Field>
                        {isInventoryPurchase && <Field><FieldLabel>Precio de venta</FieldLabel><Input type="number" min="0" value={line.sellPrice} onChange={(event) => setEditLines((current) => current.map((item) => item.id === line.id ? { ...item, sellPrice: Number(event.target.value) } : item))} /></Field>}
                        <Field><FieldLabel>Total línea</FieldLabel><Input readOnly value={money(line.quantity * line.unitPrice)} /></Field>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}

              <Field><FieldLabel>Notas</FieldLabel><Textarea value={editNotes} onChange={(event) => setEditNotes(event.target.value)} /></Field>
              <div className="grid gap-2 rounded-md border p-3 text-sm sm:grid-cols-3">
                <p>Subtotal: <strong>{money(editSubtotal)}</strong></p>
                <p>ITBIS: <strong>{money(editItbis)}</strong></p>
                <p>Total: <strong>{money(editTotal)}</strong></p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingPurchase(null)} disabled={editSaving}>Cancelar</Button>
            <Button onClick={savePurchaseEdit} disabled={editSaving}>
              {editSaving ? "Guardando..." : "Guardar cambios"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------- Diálogo: detalle de factura ---------- */}
      <Dialog open={Boolean(detailPurchase)} onOpenChange={(open) => !open && setDetailPurchase(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{detailPurchase?.invoiceNumber}</DialogTitle></DialogHeader>
          {detailPurchase && (
            <div className="flex flex-col gap-4">
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <p><span className="text-muted-foreground">Proveedor:</span> {detailPurchase.supplierName}</p>
                <p><span className="text-muted-foreground">Factura proveedor:</span> {detailPurchase.supplierInvoiceNumber || "—"}</p>
                <p><span className="text-muted-foreground">NCF:</span> {detailPurchase.ncf || "—"}</p>
                <p><span className="text-muted-foreground">Fecha:</span> {formatDate(detailPurchase.date)}</p>
                <p><span className="text-muted-foreground">Tipo:</span> {kindLabel(detailPurchase.purchaseKind)}</p>
                <p><span className="text-muted-foreground">Condición:</span> {detailPurchase.paymentType === "credito" ? "Crédito" : "Contado"}</p>
                {detailPurchase.dueDate && <p><span className="text-muted-foreground">Vence:</span> {formatDate(detailPurchase.dueDate)}</p>}
                <p><span className="text-muted-foreground">Estado:</span> {statusBadge(detailPurchase)}</p>
                <p><span className="text-muted-foreground">ITBIS:</span> {money(detailPurchase.itbis || 0)}</p>
                {isOverdue(detailPurchase) && <p className="text-red-500"><span className="text-muted-foreground">Mora:</span> {money(calculateLateFee(detailPurchase))}</p>}
              </div>
              <Table>
                <TableHeader><TableRow><TableHead>Concepto</TableHead><TableHead className="text-right">Cant.</TableHead><TableHead className="text-right">Costo</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
                <TableBody>
                  {detailPurchase.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>{item.productName}</TableCell>
                      <TableCell className="text-right">{item.quantity}</TableCell>
                      <TableCell className="text-right">{money(item.unitPrice)}</TableCell>
                      <TableCell className="text-right">{money(item.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="flex justify-end gap-6 text-sm">
                <p><span className="text-muted-foreground">Total:</span> {money(detailPurchase.total)}</p>
                <p><span className="text-muted-foreground">Pagado:</span> {money(detailPurchase.amountPaid)}</p>
                <p><span className="text-muted-foreground">Pendiente:</span> {money(Math.max(0, detailPurchase.total - detailPurchase.amountPaid))}</p>
              </div>
              {detailPurchase.notes && <p className="text-sm text-muted-foreground">Notas: {detailPurchase.notes}</p>}
              {detailPurchase.attachmentUrl ? (
                <Button variant="outline" asChild>
                  <a href={detailPurchase.attachmentUrl} target="_blank" rel="noreferrer"><Paperclip data-icon="inline-start" /> Ver factura adjunta</a>
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">Esta factura no tiene documento adjunto.</p>
              )}
              {canEdit && (
                <DialogFooter>
                  <Button variant="outline" onClick={() => openPurchaseEditor(detailPurchase)}>
                    <Pencil data-icon="inline-start" /> Editar factura
                  </Button>
                </DialogFooter>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {productCreateDialog === "armacen" && (
        <AlmacenPage
          createDialogOnly
          onCreateDialogClose={() => setProductCreateDialog(null)}
          onCreateProductDraft={addProductDraftToPurchase}
        />
      )}
      {productCreateDialog === "products" && (
        <ProductsPage
          createDialogOnly
          onCreateDialogClose={() => setProductCreateDialog(null)}
          onCreateProductDraft={addProductDraftToPurchase}
        />
      )}
    </div>
  )
}
