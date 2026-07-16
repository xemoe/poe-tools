// src/ui/components/ContextBar.tsx -- the "what kind of item is being checked"
// panel: 7 primary knobs always visible, the other 43 behind two collapsibles.
import { useState } from "react"
import { ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { CTX_FIELDS, RARITY_OPTIONS } from "../constants"
import type { CtxField } from "../constants"

/** Raw field values as edited: strings for int/enum fields, booleans for flags.
    Converted to an engine Context only at compare time (see App.buildContext),
    exactly like the old readCtx() -- so half-typed numbers never break typing. */
export type CtxValues = Record<string, string | boolean>

interface ContextBarProps {
  values: CtxValues
  onChange: (key: string, value: string | boolean) => void
  onCompare: () => void
  onReset: () => void
  status: string
}

function CtxFieldControl({
  field,
  value,
  onChange,
}: {
  field: CtxField
  value: string | boolean
  onChange: (value: string | boolean) => void
}) {
  const id = `ctx-${field.key}`
  if (field.type === "bool") {
    return (
      <div className="flex items-center gap-2">
        <Checkbox
          id={id}
          checked={value === true}
          onCheckedChange={(checked) => onChange(checked === true)}
        />
        <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
          {field.label}
        </Label>
      </div>
    )
  }
  if (field.type === "rarity" || field.type === "enum") {
    const options = field.type === "rarity" ? RARITY_OPTIONS : (field.options ?? [])
    return (
      <div className="flex flex-col gap-1">
        <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
          {field.label}
        </Label>
        <Select value={String(value)} onValueChange={onChange}>
          <SelectTrigger id={id} size="sm" className="w-30">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {options.map((o) => (
                <SelectItem key={o} value={o}>
                  {o}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
        {field.label}
      </Label>
      <Input
        id={id}
        type="number"
        min={0}
        step={1}
        className="h-8 w-30"
        value={String(value)}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

function CtxGroupGrid({
  fields,
  values,
  onChange,
}: {
  fields: CtxField[]
  values: CtxValues
  onChange: ContextBarProps["onChange"]
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-4 gap-y-3 border-t border-dashed pt-3">
      {fields.map((f) => (
        <CtxFieldControl
          key={f.key}
          field={f}
          value={values[f.key]}
          onChange={(v) => onChange(f.key, v)}
        />
      ))}
    </div>
  )
}

function CtxCollapsible({
  summary,
  fields,
  values,
  onChange,
}: {
  summary: string
  fields: CtxField[]
  values: CtxValues
  onChange: ContextBarProps["onChange"]
}) {
  const [open, setOpen] = useState(false)
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="mt-3">
      <CollapsibleTrigger className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronRight className={`size-3.5 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden />
        {summary}
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2">
        <CtxGroupGrid fields={fields} values={values} onChange={onChange} />
      </CollapsibleContent>
    </Collapsible>
  )
}

export function ContextBar({ values, onChange, onCompare, onReset, status }: ContextBarProps) {
  const primary = CTX_FIELDS.filter((f) => f.group === "primary")
  const adv = CTX_FIELDS.filter((f) => f.group === "adv")
  const poe1 = CTX_FIELDS.filter((f) => f.group === "poe1")
  return (
    <Card className="mt-5 gap-3 py-4">
      <CardHeader className="px-5">
        <CardTitle className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          Context — what kind of item is being checked
        </CardTitle>
      </CardHeader>
      <CardContent className="px-5">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          {primary.map((f) => (
            <CtxFieldControl key={f.key} field={f} value={values[f.key]} onChange={(v) => onChange(f.key, v)} />
          ))}
        </div>
        <CtxCollapsible
          summary="Advanced context (16 more fields — rarely touched, but each one can change what a filter does)"
          fields={adv}
          values={values}
          onChange={onChange}
        />
        <CtxCollapsible
          summary="PoE1 context (27 fields — only Path of Exile 1 filters ever read these)"
          fields={poe1}
          values={values}
          onChange={onChange}
        />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={onCompare}>Compare now</Button>
          <Button variant="outline" onClick={onReset}>
            Reset to endgame defaults
          </Button>
          <span className="text-sm text-muted-foreground" role="status" aria-live="polite">
            {status}
          </span>
        </div>
      </CardContent>
    </Card>
  )
}
