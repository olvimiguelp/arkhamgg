import test from "node:test"
import assert from "node:assert/strict"
import { fetchAllRows } from "./fetch-all-rows.ts"
import { warehouseOptions, ALMACEN_CATEGORY_OPTIONS } from "./almacen.ts"

test("selector independiente del límite visible y del máximo de Supabase", async () => {
  const rows = Array.from({length:1001}, (_,i)=>({category:i===1000?"Especial":"Normal"}))
  const {data,error}=await fetchAllRows((a,b)=>({data:rows.slice(a,Math.min(b+1,a+73)),error:null}))
  assert.equal(error,null)
  for(const limit of [20,50,100]){
    const options=warehouseOptions([...data.map(r=>r.category),"Vacía"," NORMAL ",...rows.slice(0,limit).map(r=>r.category)])
    const keys=options.map(o=>o.value)
    assert.ok(keys.includes("especial"))
    assert.ok(options.some(o=>o.label==="Vacía"))
    assert.ok(ALMACEN_CATEGORY_OPTIONS.every(o=>keys.includes(o.value)))
    assert.equal(new Set(keys).size,keys.length)
    assert.deepEqual(options,[...options].sort((a,b)=>a.label.localeCompare(b.label,"es")))
  }
})
