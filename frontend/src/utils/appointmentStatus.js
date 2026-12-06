export const STATUS_COLORS = {
  booked: "blue",
  checked_in: "amber",
  completed: "green",
  cancelled: "gray",
  no_show: "red",
};

export const getStatusColor = (status) => STATUS_COLORS[status] || "gray";
