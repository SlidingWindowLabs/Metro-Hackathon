import { strings } from './strings'
import { useState, type ReactNode } from 'react'
import { getCoreRowModel, getPaginationRowModel, useReactTable, type PaginationState } from '@tanstack/react-table'
import { secondary } from './ui'

export default function DataTable<T>({rows,caption,head,renderRow,paginate=false}:{
  rows:T[]; caption:string; head:ReactNode; renderRow:(row:T)=>ReactNode; paginate?:boolean
}) {
  const [pagination,setPagination]=useState<PaginationState>({pageIndex:0,pageSize:15})
  const table=useReactTable({
    data:rows, columns:[], getCoreRowModel:getCoreRowModel(),
    getPaginationRowModel:paginate?getPaginationRowModel():undefined,
    state:{pagination}, onPaginationChange:setPagination,
  })
  return <>
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-hover">{head}</thead>
        <tbody>{table.getRowModel().rows.map(row=>renderRow(row.original))}</tbody>
      </table>
    </div>
    {paginate&&table.getPageCount()>1&&<nav aria-label={strings.table_pagination} className="flex flex-wrap items-center justify-end gap-3 border-t border-line p-3 text-sm">
      <span aria-live="polite">{strings.page}{pagination.pageIndex+1}{strings.of}{table.getPageCount()}</span>
      <button className={secondary} disabled={!table.getCanPreviousPage()} onClick={()=>table.previousPage()}>{strings.previous}</button>
      <button className={secondary} disabled={!table.getCanNextPage()} onClick={()=>table.nextPage()}>{strings.next}</button>
    </nav>}
  </>
}
