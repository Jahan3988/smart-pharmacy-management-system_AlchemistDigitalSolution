type MedicineCategoryOption = {
  id: string;
  name: string;
  is_active: boolean;
};

export type MedicineFormValues = {
  name: string;
  category_id: string;
  generic_name: string | null;
  brand_name: string | null;
  strength: string | null;
  dosage_form: string | null;
  barcode: string | null;
  unit: string;
  minimum_stock: number;
  is_active?: boolean;
};

const inputClassName =
  "h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm text-[#24352b] outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15";

export function MedicineFields({
  categories,
  values,
}: {
  categories: MedicineCategoryOption[];
  values?: MedicineFormValues;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <label>
        <span className="mb-1.5 block text-xs font-medium text-[#405148]">
          Medicine name
        </span>
        <input
          className={inputClassName}
          defaultValue={values?.name ?? ""}
          maxLength={180}
          name="name"
          required
        />
      </label>
      <label>
        <span className="mb-1.5 block text-xs font-medium text-[#405148]">
          Category
        </span>
        <select
          className={inputClassName}
          defaultValue={values?.category_id ?? ""}
          name="category_id"
          required
        >
          <option value="" disabled>
            Select category
          </option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
              {!category.is_active ? " (inactive)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="mb-1.5 block text-xs font-medium text-[#405148]">
          Generic name
        </span>
        <input
          className={inputClassName}
          defaultValue={values?.generic_name ?? ""}
          maxLength={180}
          name="generic_name"
        />
      </label>
      <label>
        <span className="mb-1.5 block text-xs font-medium text-[#405148]">
          Brand
        </span>
        <input
          className={inputClassName}
          defaultValue={values?.brand_name ?? ""}
          maxLength={180}
          name="brand_name"
        />
      </label>
      <label>
        <span className="mb-1.5 block text-xs font-medium text-[#405148]">
          Strength
        </span>
        <input
          className={inputClassName}
          defaultValue={values?.strength ?? ""}
          maxLength={100}
          name="strength"
          placeholder="e.g. 500 mg"
        />
      </label>
      <label>
        <span className="mb-1.5 block text-xs font-medium text-[#405148]">
          Dosage form
        </span>
        <input
          className={inputClassName}
          defaultValue={values?.dosage_form ?? ""}
          maxLength={80}
          name="dosage_form"
          placeholder="e.g. tablet"
        />
      </label>
      <label>
        <span className="mb-1.5 block text-xs font-medium text-[#405148]">
          Barcode
        </span>
        <input
          className={inputClassName}
          defaultValue={values?.barcode ?? ""}
          maxLength={120}
          name="barcode"
        />
      </label>
      <label>
        <span className="mb-1.5 block text-xs font-medium text-[#405148]">
          Unit
        </span>
        <input
          className={inputClassName}
          defaultValue={values?.unit ?? "unit"}
          maxLength={40}
          name="unit"
          required
        />
      </label>
      <label>
        <span className="mb-1.5 block text-xs font-medium text-[#405148]">
          Minimum stock
        </span>
        <input
          className={inputClassName}
          defaultValue={values?.minimum_stock ?? 0}
          min={0}
          max={2147483647}
          name="minimum_stock"
          required
          step={1}
          type="number"
        />
      </label>
      {values?.is_active !== undefined && (
        <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium text-[#405148]">
          <input
            className="size-4 accent-[#07875d]"
            defaultChecked={values.is_active}
            name="is_active"
            type="checkbox"
          />
          Active medicine
        </label>
      )}
    </div>
  );
}
