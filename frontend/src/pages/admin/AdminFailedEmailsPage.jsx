import { useState } from "react";
import { Badge, Button, Callout, Card, Flex, Heading, Table, Text } from "@radix-ui/themes";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useFailedNotifications, useResendNotification } from "../../hooks/useUsers";
import { getApiErrorMessage } from "../../utils/apiError";

const PAGE_SIZE = 20;

// T40: emails that failed after every automatic retry, with a resend button.
const AdminFailedEmailsPage = () => {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState(null);
  const [pendingId, setPendingId] = useState(null);
  const failedQuery = useFailedNotifications({ page, limit: PAGE_SIZE });
  const resendMutation = useResendNotification();
  const items = failedQuery.data?.data?.items || [];
  const pages = failedQuery.data?.data?.pagination?.pages || 0;
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "short",
    timeStyle: "short",
  });

  const resend = async (id) => {
    setPendingId(id);
    setNotice(null);
    try {
      await resendMutation.mutateAsync(id);
      setNotice({ color: "green", text: t("failedEmails.resent") });
    } catch (error) {
      setNotice({ color: "red", text: getApiErrorMessage(error, t("common.error"), t) });
    } finally {
      setPendingId(null);
    }
  };

  return (
    <section className="admin-failed-emails page-container">
      <Heading size="7">{t("failedEmails.title")}</Heading>
      <Text as="p" color="gray" mt="1">
        {t("failedEmails.description")}
      </Text>

      {notice && (
        <Callout.Root color={notice.color} mt="4" role={notice.color === "red" ? "alert" : "status"}>
          <Callout.Text>{notice.text}</Callout.Text>
        </Callout.Root>
      )}
      {failedQuery.error && (
        <Text as="p" color="red" size="2" role="alert" mt="4">
          {getApiErrorMessage(failedQuery.error, t("common.error"), t)}
        </Text>
      )}

      <Card mt="4">
        {!failedQuery.isLoading && items.length === 0 ? (
          <Text as="p" color="gray">
            {t("failedEmails.empty")}
          </Text>
        ) : (
          <Table.Root variant="surface">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeaderCell>{t("failedEmails.lastAttemptAt")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("failedEmails.type")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("failedEmails.recipient")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("failedEmails.attempts")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("failedEmails.appointment")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("failedEmails.actions")}</Table.ColumnHeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {items.map((item) => (
                <Table.Row key={item._id}>
                  <Table.Cell>{dateFormat.format(new Date(item.lastAttemptAt))}</Table.Cell>
                  <Table.Cell>
                    <Badge variant="soft">
                      {t(`failedEmails.types.${item.type}`, { defaultValue: item.type })}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell>
                    <bdi>{item.recipient}</bdi>
                  </Table.Cell>
                  <Table.Cell>{item.attempts}</Table.Cell>
                  <Table.Cell>
                    {item.appointment ? (
                      <Link
                        to={`/admin/appointments?q=${encodeURIComponent(item.appointment.barcodeToken)}`}
                      >
                        {dateFormat.format(new Date(item.appointment.appointmentDate))}
                      </Link>
                    ) : (
                      t("failedEmails.noAppointment")
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    {item.resendable ? (
                      <Button
                        type="button"
                        size="1"
                        variant="soft"
                        disabled={pendingId !== null}
                        onClick={() => resend(item._id)}
                      >
                        {pendingId === item._id ? t("failedEmails.resending") : t("failedEmails.resend")}
                      </Button>
                    ) : (
                      <Text size="1" color="gray">
                        {t("failedEmails.notResendable")}
                      </Text>
                    )}
                  </Table.Cell>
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
            {t("failedEmails.previous")}
          </Button>
          <Text size="2">{t("failedEmails.page", { page, pages })}</Text>
          <Button
            type="button"
            variant="soft"
            disabled={page >= pages}
            onClick={() => setPage((current) => current + 1)}
          >
            {t("failedEmails.next")}
          </Button>
        </Flex>
      )}
    </section>
  );
};

export default AdminFailedEmailsPage;
