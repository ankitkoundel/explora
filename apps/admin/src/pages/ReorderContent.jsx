// src/pages/ReorderContent.jsx

import React, { useState } from "react";
import {
  Box,
  Heading,
  VStack,
  Text,
  useToast,
  Button,
} from "@chakra-ui/react";
import {
  DragDropContext,
  Droppable,
  Draggable,
} from "@hello-pangea/dnd";

const initialItems = [
  { id: "1", title: "Breaking: AI beats doctors in diagnosis" },
  { id: "2", title: "10 Things About Mars You Didn't Know" },
  { id: "3", title: "Top 5 Startup Trends in 2025" },
  { id: "4", title: "How to save 70% on groceries using AI" },
];

const ReorderContent = () => {
  const [items, setItems] = useState(initialItems);
  const toast = useToast();

  const handleDragEnd = (result) => {
    if (!result.destination) return;

    const reordered = Array.from(items);
    const [removed] = reordered.splice(result.source.index, 1);
    reordered.splice(result.destination.index, 0, removed);

    setItems(reordered);
    toast({
      title: "Reordered!",
      description: "Content order updated.",
      status: "success",
      duration: 1500,
      isClosable: true,
    });
  };

  return (
    <Box p={6}>
      <Heading fontSize="xl" mb={4}>
        Reorder Your Content
      </Heading>

      <DragDropContext onDragEnd={handleDragEnd}>
        <Droppable droppableId="content">
          {(provided) => (
            <VStack
              {...provided.droppableProps}
              ref={provided.innerRef}
              spacing={4}
              align="stretch"
            >
              {items.map((item, index) => (
                <Draggable
                  key={item.id}
                  draggableId={item.id}
                  index={index}
                >
                  {(provided, snapshot) => (
                    <Box
                      ref={provided.innerRef}
                      {...provided.draggableProps}
                      {...provided.dragHandleProps}
                      p={4}
                      bg={snapshot.isDragging ? "blue.100" : "gray.100"}
                      borderRadius="md"
                      boxShadow="sm"
                    >
                      <Text>{item.title}</Text>
                    </Box>
                  )}
                </Draggable>
              ))}
              {provided.placeholder}
            </VStack>
          )}
        </Droppable>
      </DragDropContext>

      <Button mt={6} colorScheme="blue" onClick={() => alert("Save to backend here")}>
        Save Order
      </Button>
    </Box>
  );
};

export default ReorderContent;
