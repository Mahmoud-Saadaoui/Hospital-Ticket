import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Flex,
  Heading,
  Select,
  Table,
  Text,
  TextField,
} from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useAdmins, useAuditLog } from "../../hooks/useUsers";
import { getApiErrorMessage } from "../../utils/apiError";
import { AUDIT_ACTIONS, auditActionKey as actionKey } from "../../utils/auditActions";

const ALL = "all";
const PAGE_SIZE = 20;
const emptyFilters = { actor: ALL, action: ALL, from: "", to: "" };

// Date inputs are local days; the "to" day is included up to its last millisecond.
const toRange = ({ from, to }) => ({
  from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
  to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
});

const AdminAuditPage = () => {
  const { t, i18n } = useTranslation();
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const adminsQuery = useAdmins();
  const admins = adminsQuery.data?.data?.admins || [];
  const auditQuery = useAuditLog({
    actor: filters.actor === ALL ? undefined : filters.actor,
    action: filters.action === ALL ? undefined : filters.action,
    ...toRange(filters),
    page,
    limit: PAGE_SIZE,
  });
  const entries = auditQuery.data?.data?.entries || [];
  const pagination = auditQuery.data?.data?.pagination;
  const pages = pagination?.pages || 0;
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "short",
    timeStyle: "short",
  });

  const update = (field) => (value) => {
    setFilters((current) => ({ ...current, [field]: value }));
    setPage(1);
  };

  const describe = (entry) => {
    const fields = entry.meta?.fields;
    if (Array.isArray(fields) && fields.length) {
      return t("audit.fields", { fields: fields.join(", ") });
    }
    if (entry.meta?.from && entry.meta?.to) {
      return `${entry.meta.from} → ${entry.meta.to}`;
    }
    return "";
  };

  return (
    <section className="admin-audit page-container">
      <Heading size="7">{t("audit.title")}</Heading>
      <Text as="p" color="gray" mt="1">
        {t("audit.description")}
      </Text>

      <Card mt="5">
        <Flex gap="3" wrap="wrap" align="end">
          <Flex direction="column" gap="1">
            <Text as="label" size="2" weight="medium" id="audit-actor">
              {t("audit.actor")}
            </Text>
            <Select.Root value={filters.actor} onValueChange={update("actor")}>
              <Select.Trigger aria-labelledby="audit-actor" />
              <Select.Content>
                <Select.Item value={ALL}>{t("audit.allActors")}</Select.Item>
                {admins.map((admin) => (
                  <Select.Item key={admin._id} value={admin._id}>
                    {admin.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Flex>
          <Flex direction="column" gap="1">
            <Text as="label" size="2" weight="medium" id="audit-action">
              {t("audit.action")}
            </Text>
            <Select.Root value={filters.action} onValueChange={update("action")}>
              <Select.Trigger aria-labelledby="audit-action" />
              <Select.Content>
                <Select.Item value={ALL}>{t("audit.allActions")}</Select.Item>
                {AUDIT_ACTIONS.map((action) => (
                  <Select.Item key={action} value={action}>
                    {t(actionKey(action))}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Flex>
          <Text as="label" size="2" weight="medium">
            {t("audit.from")}
            <TextField.Root
              type="date"
              value={filters.from}
              onChange={(event) => update("from")(event.target.value)}
            />
          </Text>
          <Text as="label" size="2" weight="medium">
            {t("audit.to")}
            <TextField.Root
              type="date"
              value={filters.to}
              onChange={(event) => update("to")(event.target.value)}
            />
          </Text>
          <Button
            type="button"
            variant="soft"
            color="gray"
            onClick={() => {
              setFilters(emptyFilters);
              setPage(1);
            }}
          >
            {t("audit.reset")}
          </Button>
        </Flex>
      </Card>

      {auditQuery.error && (
        <Text as="p" color="red" size="2" role="alert" mt="4">
          {getApiErrorMessage(auditQuery.error, t("common.error"), t)}
        </Text>
      )}

      <Card mt="4">
        {!auditQuery.isLoading && entries.length === 0 ? (
          <Text as="p" color="gray">
            {t("audit.empty")}
          </Text>
        ) : (
          <Table.Root variant="surface">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeaderCell>{t("audit.at")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("audit.actor")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("audit.action")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("audit.target")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("audit.details")}</Table.ColumnHeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {entries.map((entry) => (
                <Table.Row key={entry._id}>
                  <Table.Cell>{dateFormat.format(new Date(entry.at))}</Table.Cell>
                  <Table.Cell>
                    {entry.actor ? entry.actor.name : t("audit.system")}
                  </Table.Cell>
                  <Table.Cell>
                    <Badge variant="soft">{t(actionKey(entry.action))}</Badge>
                  </Table.Cell>
                  <Table.Cell>
                    {t(`audit.targets.${entry.targetType}`)}
                    {entry.targetId && (
                      <Text as="span" color="gray" size="1">
                        {" "}#{String(entry.targetId).slice(-6)}
                      </Text>
                    )}
                  </Table.Cell>
                  <Table.Cell>{describe(entry)}</Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        )}
      </Card>

      {pages > 1 && (
        <Flex gap="3" align="center" justify="center" mt="4">
          <Button
            type="button"
            variant="soft"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            {t("audit.previous")}
          </Button>
          <Text size="2">{t("audit.page", { page, pages })}</Text>
          <Button
            type="button"
            variant="soft"
            disabled={page >= pages}
            onClick={() => setPage((current) => current + 1)}
          >
            {t("audit.next")}
          </Button>
        </Flex>
      )}
    </section>
  );
};

export default AdminAuditPage;
