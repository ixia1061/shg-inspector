"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { friendlyErrorMessage } from "@/lib/utils/supabaseError";
import { vehicleSchema, type VehicleFormValues } from "@/lib/validations/vehicle.schema";
import type { Building, Vehicle } from "@/types/domain";

export function VehicleFormDialog({
  buildingId,
  vehicle,
  nextVehicleNo = 1,
  buildings,
  nextVehicleNoByBuilding,
}: {
  buildingId: string;
  vehicle?: Vehicle;
  nextVehicleNo?: number;
  /** 수정일 때만: 이동 가능한 같은 사업장의 건물 목록(소속 건물 변경용) */
  buildings?: Pick<Building, "id" | "building_no" | "name">[];
  /** 수정일 때만: 건물별 다음 차량 호수(건물을 옮기면 겹치지 않게 자동으로 채운다) */
  nextVehicleNoByBuilding?: Record<string, number>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const isEdit = !!vehicle;

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<VehicleFormValues>({
    resolver: zodResolver(vehicleSchema),
    defaultValues: {
      building_id: buildingId,
      vehicle_no: vehicle?.vehicle_no ?? nextVehicleNo,
      plate_no: vehicle?.plate_no ?? "",
      name: vehicle?.name ?? "",
      department: vehicle?.department ?? "",
    },
  });

  const buildingItems = (buildings ?? []).map((b) => ({
    value: b.id,
    label: `${b.building_no}동${b.name ? ` (${b.name})` : ""}`,
  }));

  /** 건물을 옮기면 차량 호수를 새 건물의 다음 번호로 채운다(원래 건물로 되돌리면 원래 호수). */
  function changeBuilding(next: string) {
    setValue("building_id", next);
    if (!vehicle) return;
    setValue(
      "vehicle_no",
      next === vehicle.building_id ? vehicle.vehicle_no : (nextVehicleNoByBuilding?.[next] ?? 1)
    );
  }

  async function onSubmit(values: VehicleFormValues) {
    // 건물이 바뀌면 소화기 관리번호(QR 문구)가 바뀌므로 한 번 더 확인한다.
    if (vehicle && values.building_id !== vehicle.building_id) {
      const to = buildingItems.find((b) => b.value === values.building_id)?.label ?? "선택한 건물";
      const ok = confirm(
        `이 차량을 ${to}(으)로 이동합니다.\n\n` +
          "· 차량에 실린 소화기의 관리번호가 새 건물 기준으로 바뀝니다(새 건물의 마지막 번호 뒤로 이어 붙음).\n" +
          "· 점검 이력·사진은 그대로 유지되고, 이미 붙은 옛 QR도 계속 스캔됩니다.\n" +
          "· QR 라벨은 새 관리번호로 다시 인쇄해 교체하는 것을 권장합니다.\n\n" +
          "이동하시겠습니까?"
      );
      if (!ok) return;
    }

    setSubmitting(true);
    const supabase = createClient();
    const { error } = isEdit
      ? await supabase.from("vehicles").update(values).eq("id", vehicle.id)
      : await supabase.from("vehicles").insert(values);
    setSubmitting(false);

    if (error) {
      toast.error("저장에 실패했습니다", { description: friendlyErrorMessage(error) });
      return;
    }

    toast.success(
      isEdit
        ? vehicle.building_id !== values.building_id
          ? "차량을 이동했습니다. QR 라벨을 새 관리번호로 다시 인쇄하세요"
          : "차량 정보를 수정했습니다"
        : "차량을 등록했습니다"
    );
    setOpen(false);
    if (!isEdit)
      reset({
        building_id: buildingId,
        vehicle_no: nextVehicleNo + 1,
        plate_no: "",
        name: "",
        department: "",
      });
    router.refresh();
  }

  async function handleDelete() {
    if (!vehicle) return;
    if (!confirm("이 차량을 삭제하시겠습니까?")) return;

    setSubmitting(true);
    const supabase = createClient();
    const { error } = await supabase.from("vehicles").delete().eq("id", vehicle.id);
    setSubmitting(false);

    if (error) {
      toast.error("삭제에 실패했습니다", { description: friendlyErrorMessage(error) });
      return;
    }

    toast.success("차량을 삭제했습니다");
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? (
        <DialogTrigger render={<Button variant="ghost" size="icon-xs" aria-label="차량 수정" />}>
          <Pencil className="size-3" />
        </DialogTrigger>
      ) : (
        <DialogTrigger render={<Button variant="ghost" size="sm" />}>
          <Plus className="size-4" /> 차량 추가
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? "차량 수정" : "차량 등록"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)}>
          <FieldGroup>
            {isEdit && buildingItems.length > 1 && (
              <Field>
                <FieldLabel>소속 건물</FieldLabel>
                <Select
                  items={buildingItems}
                  value={watch("building_id")}
                  onValueChange={(v) => v && changeBuilding(v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="건물" />
                  </SelectTrigger>
                  <SelectContent>
                    {buildingItems.map((b) => (
                      <SelectItem key={b.value} value={b.value}>
                        {b.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {watch("building_id") !== vehicle.building_id && (
                  <p className="text-muted-foreground text-xs">
                    건물을 바꾸면 이 차량 소화기의 관리번호가 새 건물 기준으로 바뀝니다.
                  </p>
                )}
              </Field>
            )}
            <Field data-invalid={!!errors.vehicle_no}>
              <FieldLabel htmlFor="vehicle-no">차량 번호 (건물 내 호수)</FieldLabel>
              <Input
                id="vehicle-no"
                type="number"
                {...register("vehicle_no", { valueAsNumber: true })}
              />
              <FieldError errors={errors.vehicle_no ? [errors.vehicle_no] : undefined} />
            </Field>
            <Field>
              <FieldLabel htmlFor="vehicle-plate">차량 번호판</FieldLabel>
              <Input id="vehicle-plate" placeholder="예: 12가 3456" {...register("plate_no")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="vehicle-name">차량명 (차종)</FieldLabel>
              <Input id="vehicle-name" placeholder="예: 스타렉스, 소방펌프차" {...register("name")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="vehicle-department">관리부서</FieldLabel>
              <Input id="vehicle-department" placeholder="예: 소방, 전기, 통신" {...register("department")} />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-4">
            {isEdit && (
              <Button
                type="button"
                variant="destructive"
                disabled={submitting}
                onClick={handleDelete}
                className="sm:mr-auto"
              >
                삭제
              </Button>
            )}
            <Button type="submit" disabled={submitting}>
              {submitting ? "저장 중..." : "저장"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
