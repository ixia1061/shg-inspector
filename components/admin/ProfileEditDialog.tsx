"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { updateProfileInfoAction } from "@/app/(admin)/users/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/**
 * 이름·소속 수정.
 * 가입할 때 신청자가 직접 적은 값이라 오타가 있거나 부서가 바뀔 수 있어 관리자가 고친다.
 */
export function ProfileEditDialog({
  userId,
  name,
  affiliation,
}: {
  userId: string;
  name: string;
  affiliation: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [nameValue, setNameValue] = useState(name);
  const [affiliationValue, setAffiliationValue] = useState(affiliation ?? "");
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    startTransition(async () => {
      try {
        await updateProfileInfoAction(userId, { name: nameValue, affiliation: affiliationValue });
        toast.success("정보를 수정했습니다");
        setOpen(false);
        router.refresh();
      } catch (err) {
        toast.error("수정에 실패했습니다", {
          description: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // 열 때마다 저장된 값에서 시작한다.
        if (next) {
          setNameValue(name);
          setAffiliationValue(affiliation ?? "");
        }
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground h-6 px-1"
            title="이름·소속 수정"
          />
        }
      >
        <Pencil className="size-3" />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{name} 님 정보 수정</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Field>
            <FieldLabel htmlFor={`name-${userId}`}>이름</FieldLabel>
            <Input
              id={`name-${userId}`}
              value={nameValue}
              maxLength={50}
              onChange={(e) => setNameValue(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`affiliation-${userId}`}>소속</FieldLabel>
            <Input
              id={`affiliation-${userId}`}
              value={affiliationValue}
              placeholder="예: 한국공항공사"
              maxLength={50}
              onChange={(e) => setAffiliationValue(e.target.value)}
            />
            <FieldDescription>
              소속은 점검 범위를 정할 때 참고하는 값이며 권한에는 영향이 없습니다.
            </FieldDescription>
          </Field>
        </div>
        <DialogFooter className="mt-4">
          <Button onClick={handleSave} disabled={isPending || !nameValue.trim()}>
            {isPending ? "저장 중..." : "저장"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
