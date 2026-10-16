import React, { useState, useEffect } from "react";
import {
  Box,
  Input,
  Button,
  VStack,
  HStack,
  Image,
  IconButton,
  useToast,
  Spinner,
  Text,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalCloseButton,
} from "@chakra-ui/react";
import { DeleteIcon, EditIcon, DragHandleIcon } from "@chakra-ui/icons";
import client from "../api/client";
import { PageHeader } from "../components/ui";

const CategoryManager = () => {
  const [categories, setCategories] = useState([]);
  const [title, setTitle] = useState("");
  const [image, setImage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null); // the category being edited
  // Reorder (2026-10-16): drag rows, then "Save order". savedOrder is the
  // server's order, so the page knows whether there is anything to save.
  const [savedOrder, setSavedOrder] = useState([]);
  const [draggingId, setDraggingId] = useState(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const toast = useToast();

  const fetchCategories = async () => {
    try {
      const res = await client.get("/api/category/all");
      setCategories(res.data);
      setSavedOrder(res.data.map((c) => c._id));
    } catch (error) {
      console.error("Error fetching categories:", error);
    }
  };

  const orderChanged =
    categories.length === savedOrder.length &&
    categories.some((c, i) => c._id !== savedOrder[i]);

  const onDragStart = (e, id) => {
    setDraggingId(id);
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
  };
  const onDrop = (e, overId) => {
    e.preventDefault();
    const dragged = draggingId || e.dataTransfer.getData("text/plain");
    setDraggingId(null);
    if (!dragged || dragged === overId) return;
    const from = categories.findIndex((c) => c._id === dragged);
    const to = categories.findIndex((c) => c._id === overId);
    if (from === -1 || to === -1) return;
    const next = [...categories];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setCategories(next);
  };

  const saveOrder = async () => {
    try {
      setSavingOrder(true);
      await client.post("/api/category/reorder", { ids: categories.map((c) => c._id) });
      toast({
        title: "Order saved.",
        description: "The phone shows the new order within a minute or two.",
        status: "success",
        duration: 3000,
        isClosable: true,
      });
      fetchCategories();
    } catch (error) {
      console.error("Error saving order:", error);
      toast({
        title: "Could not save the order.",
        description: error?.response?.data?.message || error.message,
        status: "error",
        duration: 5000,
        isClosable: true,
      });
    } finally {
      setSavingOrder(false);
    }
  };

  const revertOrder = () => {
    const byId = new Map(categories.map((c) => [c._id, c]));
    setCategories(savedOrder.map((id) => byId.get(id)).filter(Boolean));
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const handleAddCategory = async () => {
    if (!title || !image) {
      toast({
        title: "Title and image are required.",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    const formData = new FormData();
    formData.append("title", title);
    formData.append("image", image);

    try {
      setLoading(true);
      const res = await client.post(
        "/api/category/add-with-image",
        formData
      );
      toast({
        title: "Category added!",
        status: "success",
        duration: 2000,
        isClosable: true,
      });
      setTitle("");
      setImage(null);
      fetchCategories();
    } catch (error) {
      console.error("Error adding category:", error);
      toast({
        title: "Failed to add category.",
        description: error?.response?.data?.message,
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await client.delete(`/api/category/${id}`);
      toast({
        title: "Category deleted.",
        status: "info",
        duration: 2000,
        isClosable: true,
      });
      fetchCategories();
    } catch (error) {
      console.error("Error deleting category:", error);
      toast({
        title: "Error deleting category.",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    }
  };

  return (
    <Box>
      <PageHeader title="Manage Categories" description="Categories readers can filter by. Each needs a name and a picture." />

      <HStack spacing={4} mb={6}>
        <Input
          placeholder="New category name"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Input
          type="file"
          accept="image/*"
          onChange={(e) => setImage(e.target.files[0])}
        />
        <Button colorScheme="teal" onClick={handleAddCategory} isLoading={loading}>
          Add
        </Button>
      </HStack>

      {categories.length === 0 ? (
        <Spinner />
      ) : (
        <VStack spacing={3} align="stretch">
          <HStack justifyContent="space-between">
            <Text fontSize="sm" color="gray.600">
              Drag a row by its handle to change the order readers see. Each
              category's colour on the phone follows its place in this list.
            </Text>
            <HStack>
              <Button size="sm" onClick={revertOrder} isDisabled={!orderChanged || savingOrder}>
                Revert
              </Button>
              <Button
                size="sm"
                colorScheme="teal"
                onClick={saveOrder}
                isLoading={savingOrder}
                isDisabled={!orderChanged}
              >
                Save order
              </Button>
            </HStack>
          </HStack>
          {categories.map((category, index) => (
            <HStack
              key={category._id}
              bg={draggingId === category._id ? "teal.50" : "gray.100"}
              p={4}
              borderRadius="md"
              justifyContent="space-between"
              draggable
              onDragStart={(e) => onDragStart(e, category._id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => onDrop(e, category._id)}
              onDragEnd={() => setDraggingId(null)}
            >
              <HStack>
                <DragHandleIcon color="gray.400" cursor="grab" title="Drag to reorder" />
                <Text w="24px" color="gray.500" fontSize="sm" textAlign="right">
                  {index + 1}.
                </Text>
                {/* "contain": category pictures are kept whole (2026-10-15),
                    so the admin shows them whole too, like the phone does. */}
                <Image
                  src={category.image}
                  alt={category.title}
                  boxSize="60px"
                  objectFit="contain"
                  borderRadius="md"
                />
                <Box fontWeight="semibold">{category.title}</Box>
              </HStack>
              <HStack>
                <IconButton
                  icon={<EditIcon />}
                  aria-label={`Edit ${category.title}`}
                  title="Edit name or picture"
                  colorScheme="teal"
                  variant="outline"
                  onClick={() => setEditing(category)}
                />
                <IconButton
                  icon={<DeleteIcon />}
                  aria-label={`Delete ${category.title}`}
                  colorScheme="red"
                  onClick={() => handleDelete(category._id)}
                />
              </HStack>
            </HStack>
          ))}
        </VStack>
      )}

      {editing && (
        <EditCategoryModal
          key={editing._id}
          category={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            fetchCategories();
          }}
        />
      )}
    </Box>
  );
};

/**
 * Edit one category (2026-10-16): rename it, replace its picture, or both.
 * Renaming also moves every article that used the old name — the server does
 * that in the same request and reports how many moved.
 */
function EditCategoryModal({ category, onClose, onSaved }) {
  const toast = useToast();
  const [name, setName] = useState(category.title || "");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const trimmed = name.trim();
  const renamed = trimmed !== category.title;
  const canSave = !!trimmed && (renamed || !!file) && !busy;

  const save = async () => {
    const fd = new FormData();
    if (renamed) fd.append("title", trimmed);
    if (file) fd.append("image", file);
    try {
      setBusy(true);
      const res = await client.put(`/api/category/${category._id}`, fd);
      const moved = res?.data?.movedArticles || 0;
      toast({
        title: "Category updated.",
        description: renamed
          ? `${moved} article${moved === 1 ? "" : "s"} moved to "${trimmed}".`
          : "New picture saved.",
        status: "success",
        duration: 4000,
        isClosable: true,
      });
      onSaved();
    } catch (error) {
      console.error("Error editing category:", error);
      toast({
        title: "Could not update category.",
        description: error?.response?.data?.message || error.message,
        status: "error",
        duration: 5000,
        isClosable: true,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} isCentered>
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>Edit category</ModalHeader>
        <ModalCloseButton isDisabled={busy} />
        <ModalBody>
          <Text fontWeight="semibold" mb={1}>Name</Text>
          <Input value={name} onChange={(e) => setName(e.target.value)} mb={2} />
          {renamed && !!trimmed && (
            <Text fontSize="sm" color="gray.600" mb={3}>
              Every article filed under "{category.title}" will move to "{trimmed}".
            </Text>
          )}

          <Text fontWeight="semibold" mt={3} mb={1}>Picture</Text>
          <HStack spacing={4} mb={2} align="center">
            <Image
              src={preview || category.image}
              alt=""
              boxSize="80px"
              objectFit="contain"
              borderRadius="md"
              bg="gray.50"
            />
            <Text fontSize="sm" color="gray.600">
              {file ? "New picture (not saved yet)" : "Current picture"}
            </Text>
          </HStack>
          <Input
            type="file"
            accept="image/*"
            p={1}
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </ModalBody>
        <ModalFooter>
          <Button mr={3} onClick={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button colorScheme="teal" onClick={save} isLoading={busy} isDisabled={!canSave}>
            Save
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

export default CategoryManager;
