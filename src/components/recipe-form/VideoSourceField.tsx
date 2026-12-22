import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fieldFeedback, type RecipeFormApi } from "./form-utils";

type VideoPlatform = "YouTube" | "Instagram" | "TikTok";

export function VideoSourceField({
  form,
  submitted,
}: Readonly<{ form: RecipeFormApi; submitted: boolean }>) {
  return (
    <div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <form.Field name="videoSource.platform">
          {(field) => {
            const feedback = fieldFeedback(field, submitted);
            return (
              <div className="space-y-2">
                <Label htmlFor="video-platform">Plataforma del vídeo</Label>
                <Select
                  value={field.state.value}
                  onValueChange={(val: VideoPlatform) => {
                    field.handleChange(val);
                    // If platform is selected, ensure we initialize the object if it was undefined
                    if (!form.getFieldValue("videoSource")) {
                      form.setFieldValue("videoSource", {
                        platform: val,
                        url: "",
                      });
                    }
                  }}
                >
                  <SelectTrigger
                    id="video-platform"
                    className="w-full"
                    {...feedback.controlProps}
                  >
                    <SelectValue placeholder="Selecciona plataforma" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="YouTube">YouTube</SelectItem>
                    <SelectItem value="Instagram">Instagram</SelectItem>
                    <SelectItem value="TikTok">TikTok</SelectItem>
                  </SelectContent>
                </Select>
                {feedback.error}
              </div>
            );
          }}
        </form.Field>
        <form.Field name="videoSource.url">
          {(field) => {
            const feedback = fieldFeedback(field, submitted);
            return (
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="video-url">Enlace al vídeo</Label>
                <Input
                  id="video-url"
                  type="url"
                  value={field.state.value || ""}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    const url = e.target.value;
                    // Without a platform there is nothing to keep once the link
                    // is cleared
                    if (!url && !form.getFieldValue("videoSource")?.platform) {
                      form.setFieldValue("videoSource", undefined);
                      return;
                    }
                    field.handleChange(url);
                  }}
                  {...feedback.controlProps}
                  placeholder="https://…"
                />
                {feedback.error}
              </div>
            );
          }}
        </form.Field>
      </div>
    </div>
  );
}
