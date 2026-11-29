import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, RotateCcw, ShoppingCart } from "lucide-react";
import { DataList, type DataListColumn } from "@/components/DataList";
import { EmptyState } from "@/components/EmptyState";
import { FilterBar } from "@/components/FilterBar";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { QuantityInput } from "@/components/QuantityInput";
import { ResponsiveDialog } from "@/components/ResponsiveDialog";
import { SectionTitle } from "@/components/SectionTitle";
import { StickyActionBar } from "@/components/StickyActionBar";
import { DraftLineList, MAX_LINE_QUANTITY } from "@/components/orders/DraftLineList";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/SelectField";
import { useCategoriesQuery, useItemsQuery } from "@/hooks/useInventory";
import { formatQuantity } from "@/lib/format";
import { useOrderDraftStore, type DraftLine } from "@/stores/orderDraft.store";
import type { Item } from "@/types/inventory";

export const Route = createFileRoute("/_authenticated/items")({
  component: ItemCatalogPage,
});

const ALL_CATEGORIES = "all";

function ItemCatalogPage() {
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState(ALL_CATEGORIES);
  const [page, setPage] = useState(1);
  const buildMode = useOrderDraftStore((state) => state.building);
  const draft = useOrderDraftStore((state) => state.lines);
  const revising = useOrderDraftStore((state) => state.revising);
  const startOrder = useOrderDraftStore((state) => state.start);
  const setQuantity = useOrderDraftStore((state) => state.setQuantity);
  const clearDraft = useOrderDraftStore((state) => state.clear);
  const [orderOpen, setOrderOpen] = useState(false);

  const categoriesQuery = useCategoriesQuery();
  const itemsQuery = useItemsQuery({
    page,
    search: search || undefined,
    category_id: categoryId === ALL_CATEGORIES ? undefined : Number(categoryId),
  });

  const lines = [...draft.values()];
  const totalQuantity = lines.reduce((sum, line) => sum + line.quantity, 0);

  function exitBuildMode() {
    clearDraft();
    setOrderOpen(false);
  }

  const columns: DataListColumn<Item>[] = [
    {
      key: "name",
      header: "Item Name",
      mobile: "title",
      cell: (item) => <span className="font-medium">{item.name}</span>,
    },
    {
      key: "description",
      header: "Description",
      mobile: "hidden",
      cell: (item) => <span className="line-clamp-2 text-muted-foreground">{item.description ?? "—"}</span>,
    },
    { key: "category", header: "Category", mobile: "meta", cell: (item) => item.category?.name ?? "—" },
    { key: "unit", header: "Unit", mobile: "meta", cell: (item) => item.unit?.name ?? "—" },
  ];

  if (buildMode) {
    columns.push({
      key: "order",
      header: "Order Qty",
      align: "right",
      mobile: "subtitle",
      className: "w-40",
      cell: (item) => (
        <OrderControl item={item} quantity={draft.get(item.id)?.quantity ?? 0} onChange={setQuantity} />
      ),
    });
  }

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <PageHeader
          title="Items"
          description={revising ? `Adding items to ${revising.orderNumber}.` : "Browse the catalog available to your account."}
          actions={
            buildMode && (
              <Button variant="outline" size="sm" onClick={exitBuildMode}>
                <RotateCcw />
                {revising ? "Discard Changes" : "Discard Order"}
              </Button>
            )
          }
          primaryAction={
            !buildMode && (
              <Button onClick={startOrder}>
                <ShoppingCart />
                Start Order
              </Button>
            )
          }
        />

        <FilterBar
          search={search}
          onSearchChange={(next) => {
            setSearch(next);
            setPage(1);
          }}
          searchPlaceholder="Search items"
          activeFilterCount={categoryId === ALL_CATEGORIES ? 0 : 1}
          onClearFilters={() => {
            setCategoryId(ALL_CATEGORIES);
            setPage(1);
          }}
        >
          <SelectField
            value={categoryId}
            onChange={(value) => {
              setCategoryId(value || ALL_CATEGORIES);
              setPage(1);
            }}
            placeholder="Category"
            triggerProps={{ className: "w-full md:w-48", "aria-label": "Category" }}
            options={[
              { value: ALL_CATEGORIES, label: "All Categories" },
              ...(categoriesQuery.data ?? []).map((category) => ({ value: String(category.id), label: category.name })),
            ]}
          />
        </FilterBar>

        <DataList
          label="Items"
          columns={columns}
          rows={itemsQuery.data?.data}
          rowKey={(item) => item.id}
          isPending={itemsQuery.isPending}
          error={itemsQuery.error}
          onRetry={() => void itemsQuery.refetch()}
          isRefreshing={itemsQuery.isFetching && itemsQuery.isPlaceholderData}
          skeletonRows={8}
          empty={{ title: "No items found", description: "Try a different search or category." }}
          footer={itemsQuery.data && <Pagination meta={itemsQuery.data.meta} onPageChange={setPage} />}
        />
      </div>

      {buildMode && (
        <>
          <aside className="hidden w-80 shrink-0 border border-border bg-card lg:sticky lg:top-28 lg:block">
            <div className="border-b border-border-subtle px-4 py-3">
              <SectionTitle>Your Order</SectionTitle>
            </div>
            <OrderSummary lines={lines} totalQuantity={totalQuantity} onQuantityChange={setQuantity} />
          </aside>

          <div className="lg:hidden">
            <StickyActionBar>
              <Button className="w-full" onClick={() => setOrderOpen(true)}>
                <ShoppingCart />
                View Order ({formatQuantity(totalQuantity)})
              </Button>
            </StickyActionBar>
          </div>

          <ResponsiveDialog open={orderOpen} onOpenChange={setOrderOpen} title="Your Order">
            <OrderSummary lines={lines} totalQuantity={totalQuantity} onQuantityChange={setQuantity} />
          </ResponsiveDialog>
        </>
      )}
    </div>
  );
}

function OrderControl({
  item,
  quantity,
  onChange,
}: {
  item: Item;
  quantity: number;
  onChange: (item: Item, quantity: number) => void;
}) {
  if (quantity === 0) {
    return (
      <Button type="button" size="sm" variant="secondary" onClick={() => onChange(item, 1)}>
        <Plus />
        Add
      </Button>
    );
  }

  return (
    <QuantityInput
      label={`quantity for ${item.name}`}
      value={quantity}
      max={MAX_LINE_QUANTITY}
      onChange={(next) => onChange(item, next)}
      className="justify-start md:justify-end"
    />
  );
}

function OrderSummary({
  lines,
  totalQuantity,
  onQuantityChange,
}: {
  lines: DraftLine[];
  totalQuantity: number;
  onQuantityChange: (item: Item, quantity: number) => void;
}) {
  return (
    <div className="flex flex-col gap-4 md:p-4">
      {lines.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="No items added yet"
          description="Use Add on any item to start building your order."
        />
      ) : (
        <DraftLineList lines={lines} onQuantityChange={onQuantityChange} />
      )}

      <div className="flex items-center justify-between border-t border-border pt-3 text-sm md:text-ui">
        <span className="text-muted-foreground">Total quantity</span>
        <span className="font-mono font-semibold tabular-nums">{formatQuantity(totalQuantity)}</span>
      </div>

      <div className="flex flex-col gap-1.5">
        <Button className="w-full" disabled={lines.length === 0} render={lines.length > 0 ? <Link to="/orders/review" /> : undefined}>
          Review Order
        </Button>
      </div>
    </div>
  );
}
