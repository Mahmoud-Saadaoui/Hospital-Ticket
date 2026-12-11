import { Callout } from "@radix-ui/themes";
import { ExclamationTriangleIcon } from "@radix-ui/react-icons";

// The one way an inline error looks: a Terracotta-soft panel with an icon
// (DESIGN.md §8). `id` lets inputs point at it with aria-describedby.
const FormError = ({ children, id, size = "2", className }) => {
  if (!children) return null;

  return (
    <Callout.Root
      color="red"
      size="1"
      role="alert"
      aria-live="assertive"
      id={id}
      className={className ? `form-error ${className}` : "form-error"}
    >
      <Callout.Icon>
        <ExclamationTriangleIcon />
      </Callout.Icon>
      <Callout.Text size={size}>{children}</Callout.Text>
    </Callout.Root>
  );
};

export default FormError;
