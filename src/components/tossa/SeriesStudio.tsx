import { Link, useLocation } from "@tanstack/react-router";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Eye,
  Layers,
  PenLine,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { AppShell, StatCard, type Role } from "@/components/tossa/AppShell";
import { Badge, Button, CustomSelect, Field, Input, Panel, Textarea } from "@/components/tossa/kit";
import { api, formatApiErrorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";

function calculateReadingStats(text: string) {
  const clean = text.replace(/<[^>]*>/g, "").trim();
  const words = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
  const minutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 220));
  return { words, minutes };
}

export function SeriesStudio({ role = "writer" }: { role?: "writer" | "admin" }) {
  const isAdmin = role === "admin";
  const queryClient = useQueryClient();
  const endpointPrefix = isAdmin ? "/admin/stories" : "/writer/stories";

  const location = useLocation();
  const searchObj: any = location?.search || {};
  const searchStr: string = location?.searchStr || (typeof window !== "undefined" ? window.location.search : "");

  // Initialize state synchronously from router location (SSR + Client identical)
  const initialUrl = useMemo(() => {
    let isNew = false;
    let seriesSlug: string | null = null;
    let viewParam: string | null = null;
    let chapterParam: string | null = null;

    if (searchObj && typeof searchObj === "object") {
      isNew = searchObj.new === "true" || searchObj.new === true;
      seriesSlug = (searchObj.series || searchObj.storyId || searchObj.id || null) as string | null;
      viewParam = (searchObj.view || null) as string | null;
      chapterParam = (searchObj.chapter || null) as string | null;
    }

    if (!seriesSlug && !isNew && searchStr) {
      try {
        const sp = new URLSearchParams(searchStr);
        isNew = sp.get("new") === "true";
        seriesSlug = sp.get("series") || sp.get("storyId") || sp.get("id");
        viewParam = sp.get("view");
        chapterParam = sp.get("chapter");
      } catch {
        // Ignore
      }
    }

    const parsedChapterIdx = chapterParam && !isNaN(Number(chapterParam)) ? Math.max(0, parseInt(chapterParam, 10) - 1) : 0;

    let targetView: "list" | "hub" | "canvas" = "list";
    if (seriesSlug || isNew) {
      targetView = viewParam === "canvas" ? "canvas" : "hub";
    }

    return {
      viewMode: targetView,
      initialSlug: seriesSlug,
      isNew,
      initialChapterIdx: parsedChapterIdx,
    };
  }, [searchObj, searchStr]);

  // 3-Tier Views:
  // "list"   = All Series Portfolio (Default view displaying all serialized story cards)
  // "hub"    = Selected Series Chapter Roadmap & Management
  // "canvas" = Distraction-Free Chapter Prose Writing Space
  const [viewMode, setViewMode] = useState<"list" | "hub" | "canvas">(initialUrl.viewMode);

  // Active Series state
  const [activeSeries, setActiveSeries] = useState<any | null>(null);
  const [isEditingSeriesMeta, setIsEditingSeriesMeta] = useState(initialUrl.isNew);
  const [isCreatingNewSeries, setIsCreatingNewSeries] = useState(initialUrl.isNew);

  // Series Form State
  const [seriesTitle, setSeriesTitle] = useState("");
  const [seriesDek, setSeriesDek] = useState("");
  const [seriesCategory, setSeriesCategory] = useState("");
  const [seriesTags, setSeriesTags] = useState("");
  const [seriesStatus, setSeriesStatus] = useState<"ONGOING" | "COMPLETED">("ONGOING");
  const [isChangingSeriesStatus, setIsChangingSeriesStatus] = useState(false);
  const [isSavingSeriesMeta, setIsSavingSeriesMeta] = useState(false);
  const [showOngoingConflictModal, setShowOngoingConflictModal] = useState<any | null>(null);

  // Chapters State
  const [chapters, setChapters] = useState<any[]>([]);
  const [activeChapterIndex, setActiveChapterIndex] = useState<number>(initialUrl.initialChapterIdx);
  const [chapterTitleInput, setChapterTitleInput] = useState("");
  const [chapterContentInput, setChapterContentInput] = useState("");
  const [isSavingChapter, setIsSavingChapter] = useState(false);
  const [hasUnsavedChapterChanges, setHasUnsavedChapterChanges] = useState(false);
  const [showBulkSubmitModal, setShowBulkSubmitModal] = useState(false);
  const [isBulkSubmitting, setIsBulkSubmitting] = useState(false);

  // Query: Categories List
  const { data: categoriesData } = useQuery({
    queryKey: ["categories-list"],
    queryFn: async () => {
      const res: any = await api.get("/public/categories/");
      const unwrapped = res?.data !== undefined ? res.data : res;
      return Array.isArray(unwrapped) ? unwrapped : Array.isArray(unwrapped?.results) ? unwrapped.results : [];
    },
  });

  const categoriesList = useMemo(() => {
    return Array.isArray(categoriesData) ? categoriesData : [];
  }, [categoriesData]);

  // Category Management in Studio
  const [showAddCategoryModal, setShowAddCategoryModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryDesc, setNewCategoryDesc] = useState("");
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);

  const handleCreateCategory = async (e?: React.FormEvent | React.MouseEvent | React.KeyboardEvent) => {
    if (e && "preventDefault" in e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!newCategoryName.trim()) {
      toast.error("Category name is required");
      return;
    }
    setIsCreatingCategory(true);
    try {
      const res = await api.post("/admin/categories/", {
        name: newCategoryName.trim(),
        description: newCategoryDesc.trim() || "Series Category",
        category_type: "STORY",
      });
      const createdCat = res.data?.data || res.data;
      toast.success(`Category "${newCategoryName}" created successfully!`);
      await queryClient.invalidateQueries({ queryKey: ["categories-list"] });
      await queryClient.invalidateQueries({ queryKey: ["public-categories"] });
      if (createdCat?.slug || createdCat?.id) {
        setSeriesCategory(createdCat.slug || createdCat.id);
      }
      setNewCategoryName("");
      setNewCategoryDesc("");
      setShowAddCategoryModal(false);
    } catch (err: any) {
      toast.error("Failed to create category", { description: formatApiErrorMessage(err) });
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const handleDeleteCategory = async (catId: string, catName: string) => {
    if (!window.confirm(`Are you sure you want to delete the category "${catName}"?`)) {
      return;
    }
    try {
      await api.delete(`/admin/categories/${catId}/`);
      toast.success(`Category "${catName}" deleted successfully.`);
      await queryClient.invalidateQueries({ queryKey: ["categories-list"] });
      await queryClient.invalidateQueries({ queryKey: ["public-categories"] });
      if (seriesCategory === catId) {
        setSeriesCategory("");
      }
    } catch (err: any) {
      toast.error("Failed to delete category", { description: formatApiErrorMessage(err) });
    }
  };

  // Query: All Series authored by Writer/Admin
  const {
    data: allSeriesData,
    isLoading: isLoadingAllSeries,
    refetch: refetchAllSeries,
  } = useQuery({
    queryKey: [isAdmin ? "admin-all-series" : "writer-all-series", role],
    queryFn: async () => {
      const res: any = await api.get(`${endpointPrefix}/series/`);
      const unwrapped = res?.data?.data !== undefined ? res.data.data : res?.data !== undefined ? res.data : res;
      return Array.isArray(unwrapped) ? unwrapped : Array.isArray(unwrapped?.results) ? unwrapped.results : [];
    },
  });

  const seriesList = useMemo(() => {
    return Array.isArray(allSeriesData) ? allSeriesData : [];
  }, [allSeriesData]);

  // Query: Active Ongoing Series
  const { data: activeOngoingSeriesData, refetch: refetchActiveOngoingSeries } = useQuery({
    queryKey: [isAdmin ? "admin-active-ongoing-series" : "writer-active-ongoing-series", role],
    queryFn: async () => {
      const res: any = await api.get(`${endpointPrefix}/active-series/`);
      const unwrapped = res?.data?.data !== undefined ? res.data.data : res?.data !== undefined ? res.data : res;
      if (unwrapped && typeof unwrapped === "object" && !Array.isArray(unwrapped) && (unwrapped.id || unwrapped.slug)) {
        return unwrapped;
      }
      return null;
    },
  });

  const syncUrlState = (
    targetView: "list" | "hub" | "canvas",
    seriesSlugOrId?: string | null,
    chapterIdx?: number | null,
    isNew?: boolean
  ) => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      if (targetView === "list") {
        url.searchParams.delete("series");
        url.searchParams.delete("storyId");
        url.searchParams.delete("id");
        url.searchParams.delete("view");
        url.searchParams.delete("chapter");
        url.searchParams.delete("new");
      } else if (targetView === "hub") {
        if (seriesSlugOrId) {
          url.searchParams.set("series", seriesSlugOrId);
          url.searchParams.delete("new");
        } else if (isNew) {
          url.searchParams.set("new", "true");
          url.searchParams.delete("series");
        }
        url.searchParams.delete("view");
        url.searchParams.delete("chapter");
      } else if (targetView === "canvas") {
        if (seriesSlugOrId) {
          url.searchParams.set("series", seriesSlugOrId);
        }
        url.searchParams.set("view", "canvas");
        if (chapterIdx !== undefined && chapterIdx !== null) {
          url.searchParams.set("chapter", String(chapterIdx + 1));
        }
        url.searchParams.delete("new");
      }
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    } catch {
      // Ignore if URL parse fails
    }
  };

  const selectSeries = (s: any, targetView: "hub" | "canvas" = "hub", targetChapterIdx?: number) => {
    setActiveSeries(s);
    setSeriesTitle(s.title || "");
    setSeriesDek(s.dek || s.subtitle || "");
    setSeriesCategory(s.categorySlug || s.category?.slug || s.category?.id || "");
    const tagsVal = s.tags ? (Array.isArray(s.tags) ? s.tags.map((t: any) => t.name || t).join(", ") : s.tags) : "";
    setSeriesTags(tagsVal);
    setSeriesStatus(s.series_status || "ONGOING");
    setIsEditingSeriesMeta(false);
    setIsCreatingNewSeries(false);
    setViewMode(targetView);
    const resolvedChapterIdx = targetChapterIdx !== undefined ? targetChapterIdx : activeChapterIndex;
    if (targetChapterIdx !== undefined) {
      setActiveChapterIndex(targetChapterIdx);
    }
    syncUrlState(targetView, s.slug || s.id, resolvedChapterIdx);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const restoredFromUrlRef = useRef(false);

  // Auto-restore series state from URL params on refresh / deep link
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const isNew = params.get("new") === "true";
      const targetSlug = params.get("series") || params.get("storyId") || params.get("id");
      const urlView = (params.get("view") === "canvas" ? "canvas" : "hub") as "hub" | "canvas";
      const urlChapter = params.get("chapter");
      const targetChapterIdx = urlChapter && !isNaN(Number(urlChapter)) ? Math.max(0, parseInt(urlChapter, 10) - 1) : 0;

      if (isNew && !restoredFromUrlRef.current) {
        restoredFromUrlRef.current = true;
        proceedWithNewSeries();
        return;
      }

      if (targetSlug && (!activeSeries || (activeSeries.slug !== targetSlug && activeSeries.id !== targetSlug))) {
        const found = seriesList.find((s: any) => s.slug === targetSlug || s.id === targetSlug);
        if (found) {
          restoredFromUrlRef.current = true;
          selectSeries(found, urlView, targetChapterIdx);
        } else if (!restoredFromUrlRef.current) {
          api.get(`${endpointPrefix}/${targetSlug}/`).then((res: any) => {
            const data = res?.data?.data || res?.data || res;
            if (data && (data.id || data.slug)) {
              restoredFromUrlRef.current = true;
              selectSeries(data, urlView, targetChapterIdx);
            } else {
              setViewMode("list");
              syncUrlState("list");
            }
          }).catch(() => {
            setViewMode("list");
            syncUrlState("list");
          });
        }
      }
    }
  }, [seriesList]);

  // Handle browser Back / Forward buttons
  useEffect(() => {
    const handlePopState = () => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams(window.location.search);
      const targetSlug = params.get("series") || params.get("storyId") || params.get("id");
      const isNew = params.get("new") === "true";
      const urlView = (params.get("view") === "canvas" ? "canvas" : "hub") as "hub" | "canvas";
      const urlChapter = params.get("chapter");
      const targetChapterIdx = urlChapter && !isNaN(Number(urlChapter)) ? Math.max(0, parseInt(urlChapter, 10) - 1) : 0;

      if (!targetSlug && !isNew) {
        setViewMode("list");
        setActiveSeries(null);
        setIsCreatingNewSeries(false);
      } else if (isNew) {
        proceedWithNewSeries();
      } else if (targetSlug) {
        const found = seriesList.find((s: any) => s.slug === targetSlug || s.id === targetSlug);
        if (found) {
          selectSeries(found, urlView, targetChapterIdx);
        } else {
          api.get(`${endpointPrefix}/${targetSlug}/`).then((res: any) => {
            const data = res?.data?.data || res?.data || res;
            if (data && (data.id || data.slug)) {
              selectSeries(data, urlView, targetChapterIdx);
            }
          }).catch(() => {});
        }
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [seriesList]);

  // Query Chapters for Active Series
  const activeSeriesSlug = activeSeries?.slug || activeSeries?.id || null;
  const {
    data: chaptersData,
    isLoading: isLoadingChapters,
    refetch: refetchChapters,
  } = useQuery({
    queryKey: ["story-chapters", activeSeriesSlug, role],
    queryFn: async () => {
      if (!activeSeriesSlug) return [];
      const res: any = await api.get(`${endpointPrefix}/${activeSeriesSlug}/chapters/`);
      const unwrapped = res?.data?.data !== undefined ? res.data.data : res?.data !== undefined ? res.data : res;
      return Array.isArray(unwrapped) ? unwrapped : Array.isArray(unwrapped?.results) ? unwrapped.results : [];
    },
    enabled: !!activeSeriesSlug,
  });

  // Synchronize chapters data
  useEffect(() => {
    if (chaptersData && Array.isArray(chaptersData)) {
      setChapters(chaptersData);
      
      let targetIdx = activeChapterIndex;
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const urlChapter = params.get("chapter");
        if (urlChapter && !isNaN(Number(urlChapter))) {
          const parsed = Math.max(0, parseInt(urlChapter, 10) - 1);
          if (parsed < chaptersData.length) {
            targetIdx = parsed;
          }
        }
      }
      
      const safeIdx = targetIdx < chaptersData.length ? targetIdx : 0;
      setActiveChapterIndex(safeIdx);
      if (chaptersData[safeIdx]) {
        setChapterTitleInput(chaptersData[safeIdx].title || "");
        setChapterContentInput(chaptersData[safeIdx].content || "");
        setHasUnsavedChapterChanges(false);
      }
    }
  }, [chaptersData]);

  // Aggregate Metrics for Active Series
  const totalChapterWords = useMemo(() => {
    return chapters.reduce((acc, c, idx) => {
      if (idx === activeChapterIndex && chapterContentInput) {
        return acc + calculateReadingStats(chapterContentInput).words;
      }
      return acc + (c.word_count || calculateReadingStats(c.content || "").words || 0);
    }, 0);
  }, [chapters, activeChapterIndex, chapterContentInput]);

  const totalSeriesWords = useMemo(() => {
    const dekWords = calculateReadingStats(seriesDek).words;
    return totalChapterWords + dekWords;
  }, [totalChapterWords, seriesDek]);

  const totalSeriesMinutes = useMemo(() => {
    if (totalSeriesWords === 0) return 1;
    return Math.max(1, Math.ceil(totalSeriesWords / 220));
  }, [totalSeriesWords]);

  const activeChapterStats = useMemo(() => {
    return calculateReadingStats(chapterContentInput);
  }, [chapterContentInput]);

  // Chapters eligible for one-click bulk submission (DRAFT or REJECTED)
  const submittableChapters = useMemo(() => {
    return chapters.filter((ch: any) => {
      const st = ch.status || "DRAFT";
      return st === "DRAFT" || st === "REJECTED";
    });
  }, [chapters]);

  const incompleteSubmittableChapters = useMemo(() => {
    return submittableChapters.filter((ch: any) => {
      const words = ch.word_count || calculateReadingStats(ch.content || "").words || 0;
      const chars = (ch.content || "").replace(/<[^>]*>/g, "").trim().length;
      return !ch.id || (words < 5 && chars < 20);
    });
  }, [submittableChapters]);

  // Handler: Bulk Submit All Draft/Revision Chapters in One Click
  const handleBulkSubmitChapters = async () => {
    if (!activeSeriesSlug) return;
    if (submittableChapters.length === 0) {
      toast.info("All chapters have already been submitted or published.");
      return;
    }
    if (incompleteSubmittableChapters.length > 0) {
      toast.error("Some chapters are incomplete", {
        description: "Please save prose (at least 20 characters) for all draft chapters before submitting.",
      });
      return;
    }

    setIsBulkSubmitting(true);
    try {
      const res: any = await api.post(`${endpointPrefix}/${activeSeriesSlug}/chapters/submit-all/`, {});
      const count = res?.data?.data?.submitted_count ?? res?.data?.submitted_count ?? submittableChapters.length;
      toast.success(
        isAdmin
          ? `${count} ${count === 1 ? "chapter" : "chapters"} published live!`
          : `${count} ${count === 1 ? "chapter" : "chapters"} submitted for editorial review!`,
        {
          description: isAdmin
            ? `All chapters in "${seriesTitle}" are now live for readers.`
            : `Your entire series "${seriesTitle}" is now queued for a single editorial review.`,
        }
      );
      setShowBulkSubmitModal(false);
      await Promise.all([
        refetchChapters(),
        refetchAllSeries(),
        queryClient.invalidateQueries({ queryKey: [isAdmin ? "admin-stories" : "writer-stories"] }),
      ]);
    } catch (err: any) {
      toast.error("Bulk submission failed", {
        description: formatApiErrorMessage(err),
      });
    } finally {
      setIsBulkSubmitting(false);
    }
  };

  // Stats across entire portfolio
  const ongoingSeriesCount = useMemo(() => {
    return seriesList.filter((s: any) => s.series_status === "ONGOING" || s.series_status === "ongoing").length;
  }, [seriesList]);

  const completedSeriesCount = useMemo(() => {
    return seriesList.filter((s: any) => s.series_status === "COMPLETED" || s.series_status === "completed").length;
  }, [seriesList]);

  const totalPortfolioChapters = useMemo(() => {
    return seriesList.reduce((acc: number, s: any) => acc + (s.chapter_count || s.chapters?.length || 0), 0);
  }, [seriesList]);

  // Handler: Start New Series with Ongoing Series Guard
  const handleOpenNewSeriesModal = () => {
    // If writer already has an ongoing series, show the friendly conflict dialog
    if (!isAdmin && activeOngoingSeriesData && (activeOngoingSeriesData.id || activeOngoingSeriesData.slug)) {
      setShowOngoingConflictModal(activeOngoingSeriesData);
      return;
    }
    proceedWithNewSeries();
  };

  const proceedWithNewSeries = () => {
    setActiveSeries(null);
    setSeriesTitle("");
    setSeriesDek("");
    setSeriesCategory("");
    setSeriesTags("");
    setSeriesStatus("ONGOING");
    setChapters([]);
    setIsCreatingNewSeries(true);
    setIsEditingSeriesMeta(true);
    setShowOngoingConflictModal(null);
    setViewMode("hub");
    syncUrlState("hub", null, null, true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCompleteCurrentAndStartNew = async () => {
    if (!showOngoingConflictModal) return;
    const targetSlug = showOngoingConflictModal.slug || showOngoingConflictModal.id;
    setIsChangingSeriesStatus(true);
    try {
      await api.post(`${endpointPrefix}/${targetSlug}/series-status/`, {
        series_status: "COMPLETED",
      });
      toast.success(`"${showOngoingConflictModal.title}" marked as Completed! Starting your new series.`);
      await Promise.all([refetchAllSeries(), refetchActiveOngoingSeries()]);
      proceedWithNewSeries();
    } catch (err: any) {
      toast.error("Could not finalize previous series", { description: formatApiErrorMessage(err) });
    } finally {
      setIsChangingSeriesStatus(false);
    }
  };

  // Handler: Select Chapter to Edit
  const handleOpenChapterEditor = (idx: number) => {
    if (chapters[activeChapterIndex]) {
      setChapters((prev) => {
        const copy = [...prev];
        copy[activeChapterIndex] = {
          ...copy[activeChapterIndex],
          title: chapterTitleInput,
          content: chapterContentInput,
        };
        return copy;
      });
    }
    setActiveChapterIndex(idx);
    const target = chapters[idx];
    setChapterTitleInput(target?.title || "");
    setChapterContentInput(target?.content || "");
    setHasUnsavedChapterChanges(false);
    setViewMode("canvas");
    syncUrlState("canvas", activeSeriesSlug, idx);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Handler: Save Series Metadata
  const handleSaveSeriesMeta = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!seriesTitle.trim() || seriesTitle.trim().length < 2) {
      toast.error("Series Title is required (at least 2 characters).");
      return;
    }
    if (!seriesDek.trim() || seriesDek.trim().length < 3) {
      toast.error("Series Premise / Synopsis is required.");
      return;
    }

    setIsSavingSeriesMeta(true);
    try {
      if (isCreatingNewSeries || !activeSeriesSlug) {
        // Create new multi-chapter story
        const res: any = await api.post(`${endpointPrefix}/`, {
          title: seriesTitle.trim(),
          dek: seriesDek.trim(),
          subtitle: seriesDek.trim(),
          content: "",
          is_multi_chapter: true,
          series_status: "ONGOING",
          status: isAdmin ? "PUBLISHED" : "DRAFT",
          category_slug: seriesCategory || undefined,
          tags: seriesTags ? seriesTags.split(",").map((t) => t.trim()).filter(Boolean) : [],
        });
        const created = res?.data?.data || res?.data || res;
        toast.success(`Series "${seriesTitle}" created! You can now add chapters.`);
        await Promise.all([refetchAllSeries(), refetchActiveOngoingSeries()]);
        selectSeries(created, "hub");
      } else {
        // Update existing series details
        const res: any = await api.patch(`${endpointPrefix}/${activeSeriesSlug}/`, {
          title: seriesTitle.trim(),
          dek: seriesDek.trim(),
          subtitle: seriesDek.trim(),
          category_slug: seriesCategory || undefined,
          tags: seriesTags ? seriesTags.split(",").map((t) => t.trim()).filter(Boolean) : [],
          estimated_reading_time: totalSeriesMinutes,
        });
        const updated = res?.data?.data || res?.data || res;
        toast.success("Series details updated.");
        await Promise.all([refetchAllSeries(), refetchActiveOngoingSeries()]);
        selectSeries(updated, "hub");
      }
    } catch (err: any) {
      toast.error("Could not save series details", {
        description: formatApiErrorMessage(err),
      });
    } finally {
      setIsSavingSeriesMeta(false);
    }
  };

  // Handler: Toggle Series Status (Ongoing / Completed)
  const handleToggleSeriesStatus = async (newStatus: "ONGOING" | "COMPLETED", targetStory?: any) => {
    const slugToUpdate = targetStory ? targetStory.slug || targetStory.id : activeSeriesSlug;
    if (!slugToUpdate) return;
    setIsChangingSeriesStatus(true);
    try {
      await api.post(`${endpointPrefix}/${slugToUpdate}/series-status/`, {
        series_status: newStatus,
      });
      setSeriesStatus(newStatus);
      toast.success(
        newStatus === "COMPLETED"
          ? "Series marked as Completed! Narrative arc finalized."
          : "Series reopened as Ongoing."
      );
      await Promise.all([
        refetchAllSeries(),
        refetchActiveOngoingSeries(),
        queryClient.invalidateQueries({ queryKey: [isAdmin ? "admin-stories" : "writer-stories"] }),
      ]);
    } catch (err: any) {
      toast.error("Could not update series status", {
        description: formatApiErrorMessage(err),
      });
    } finally {
      setIsChangingSeriesStatus(false);
    }
  };

  // Handler: Save Chapter (Draft or Submit/Publish)
  const handleSaveCurrentChapter = async (targetStatus?: "DRAFT" | "PENDING_REVIEW" | "PUBLISHED") => {
    if (!activeSeriesSlug) {
      toast.error("Please create or select a series first.");
      return;
    }

    const currentChapter = chapters[activeChapterIndex];
    const chapterId = currentChapter?.id;
    const finalTitle = chapterTitleInput.trim() || `Chapter ${activeChapterIndex + 1}`;
    const defaultPublishStatus = isAdmin ? "PUBLISHED" : "PENDING_REVIEW";
    const statusToApply = targetStatus || defaultPublishStatus;

    if (statusToApply !== "DRAFT") {
      if (!chapterContentInput.trim() || activeChapterStats.words < 20) {
        toast.error("Please write substantial chapter prose before submitting (at least 20 words).");
        return;
      }
    }

    setIsSavingChapter(true);
    try {
      if (chapterId) {
        // Update existing chapter
        const endpoint = `${endpointPrefix}/${activeSeriesSlug}/chapters/${chapterId}/`;
        await api.patch(endpoint, {
          title: finalTitle,
          content: chapterContentInput,
          status: statusToApply,
          order: activeChapterIndex + 1,
        });

        if (statusToApply === "PENDING_REVIEW" && !isAdmin) {
          try {
            await api.post(`${endpointPrefix}/${activeSeriesSlug}/chapters/${chapterId}/submit/`);
          } catch {
            // Already set status
          }
        }

        toast.success(
          statusToApply === "PUBLISHED"
            ? `"${finalTitle}" published live!`
            : statusToApply === "PENDING_REVIEW"
            ? `"${finalTitle}" submitted for editorial review!`
            : `"${finalTitle}" saved as draft.`
        );
      } else {
        // Create new chapter
        const endpoint = `${endpointPrefix}/${activeSeriesSlug}/chapters/`;
        await api.post(endpoint, {
          title: finalTitle,
          content: chapterContentInput,
          status: statusToApply,
          order: activeChapterIndex + 1,
        });

        toast.success(
          statusToApply === "PUBLISHED"
            ? `"${finalTitle}" created and published live!`
            : statusToApply === "PENDING_REVIEW"
            ? `"${finalTitle}" created and submitted for review!`
            : `"${finalTitle}" created as draft.`
        );
      }

      setHasUnsavedChapterChanges(false);
      await refetchChapters();
      await refetchAllSeries();
    } catch (err: any) {
      toast.error("Could not save chapter", {
        description: formatApiErrorMessage(err),
      });
    } finally {
      setIsSavingChapter(false);
    }
  };

  // Handler: Add New Chapter
  const handleAddNewChapter = () => {
    if (!activeSeriesSlug) {
      handleOpenNewSeriesModal();
      return;
    }
    const newOrder = chapters.length + 1;
    const newChapterObj = {
      title: `Chapter ${newOrder}`,
      content: "",
      order: newOrder,
      status: "DRAFT",
      word_count: 0,
    };
    const newIdx = chapters.length;
    setChapters((prev) => [...prev, newChapterObj]);
    setActiveChapterIndex(newIdx);
    setChapterTitleInput(`Chapter ${newOrder}`);
    setChapterContentInput("");
    setHasUnsavedChapterChanges(false);
    setViewMode("canvas");
    syncUrlState("canvas", activeSeriesSlug, newIdx);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Handler: Delete Chapter
  const handleDeleteChapter = async (idx: number) => {
    const ch = chapters[idx];
    if (!window.confirm(`Are you sure you want to delete "${ch.title || `Chapter ${idx + 1}`}"?`)) {
      return;
    }
    if (ch.id && activeSeriesSlug) {
      try {
        await api.delete(`${endpointPrefix}/${activeSeriesSlug}/chapters/${ch.id}/`);
        toast.info("Chapter deleted.");
        await refetchChapters();
        await refetchAllSeries();
      } catch (err: any) {
        toast.error("Could not delete chapter", { description: formatApiErrorMessage(err) });
      }
    } else {
      setChapters((prev) => prev.filter((_, i) => i !== idx));
      if (activeChapterIndex >= idx) {
        setActiveChapterIndex(Math.max(0, activeChapterIndex - 1));
      }
    }
  };

  // Handler: Reorder Chapter Up/Down
  const handleReorderChapter = async (idx: number, direction: "up" | "down") => {
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= chapters.length) return;

    const newChapters = [...chapters];
    const temp = newChapters[idx];
    newChapters[idx] = newChapters[targetIdx];
    newChapters[targetIdx] = temp;

    setChapters(newChapters);
    if (activeChapterIndex === idx) {
      setActiveChapterIndex(targetIdx);
    } else if (activeChapterIndex === targetIdx) {
      setActiveChapterIndex(idx);
    }

    if (activeSeriesSlug && newChapters.every((c) => c.id)) {
      try {
        const orderedIds = newChapters.map((c) => c.id);
        await api.post(`${endpointPrefix}/${activeSeriesSlug}/chapters/reorder/`, {
          ordered_ids: orderedIds,
        });
        toast.success("Chapters reordered.");
        await refetchChapters();
      } catch (err: any) {
        toast.error("Could not save chapter order", { description: formatApiErrorMessage(err) });
      }
    }
  };

  // ===========================================================================
  // STUDIO LOADING STATE (Prevents flash of Series Portfolio list on refresh)
  // ===========================================================================
  if (viewMode !== "list" && !activeSeries && !isCreatingNewSeries) {
    return (
      <AppShell
        role={role}
        title={isAdmin ? "Admin Series Studio" : "Series Studio"}
        blurb="Loading series workspace…"
      >
        <div className="flex flex-col items-center justify-center min-h-[420px] space-y-4 rounded-3xl border border-border bg-surface p-12 text-center shadow-sm">
          <div className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
            <RefreshCw className="size-6 animate-spin text-primary" />
          </div>
          <p className="font-display font-bold text-lg text-heading">
            Loading Series Workspace…
          </p>
          <p className="text-xs text-subtle max-w-sm">
            Fetching narrative structure, chapter roadmap, and metadata.
          </p>
        </div>
      </AppShell>
    );
  }

  // ===========================================================================
  // VIEW 1: CHAPTER PROSE CANVAS (Distraction-Free Writer)
  // ===========================================================================
  if (viewMode === "canvas") {
    const currentChapter = chapters[activeChapterIndex] || {};
    const chStatus = currentChapter.status || "DRAFT";

    return (
      <AppShell
        role={role}
        title={isAdmin ? "Admin Chapter Studio" : "Chapter Studio"}
        blurb={`Writing for series: "${seriesTitle || "Untitled Series"}"`}
      >
        <div className="mx-auto max-w-4xl space-y-6">
          {/* Top Clean Navigation & Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface/90 p-4 shadow-sm backdrop-blur-xs">
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="ghostOutline"
                size="sm"
                onClick={() => {
                  setViewMode("hub");
                  syncUrlState("hub", activeSeriesSlug);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="gap-1.5 text-xs font-bold cursor-pointer"
              >
                <ArrowLeft className="size-3.5" /> Back to Chapter List
              </Button>

              <div className="h-4 w-px bg-border hidden sm:block" />

              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-heading">
                  Chapter {activeChapterIndex + 1} of {chapters.length}
                </span>
                <Badge
                  tone={
                    chStatus === "PUBLISHED"
                      ? "success"
                      : chStatus === "PENDING_REVIEW"
                      ? "warning"
                      : chStatus === "REJECTED"
                      ? "error"
                      : "neutral"
                  }
                  className="text-[0.625rem] px-2 py-0.5 font-bold"
                >
                  {chStatus === "PUBLISHED"
                    ? "Published Live"
                    : chStatus === "PENDING_REVIEW"
                    ? "In Review"
                    : chStatus === "REJECTED"
                    ? "Needs Revision"
                    : "Draft"}
                </Badge>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-subtle font-medium hidden md:inline">
                {activeChapterStats.words.toLocaleString()} words · ~{activeChapterStats.minutes}m read
              </span>

              <Button
                type="button"
                variant="ghostOutline"
                size="sm"
                disabled={isSavingChapter}
                onClick={() => handleSaveCurrentChapter("DRAFT")}
                className="gap-1.5 text-xs font-bold h-9 cursor-pointer"
              >
                <Save className="size-3.5" /> {isSavingChapter ? "Saving..." : "Save Draft"}
              </Button>

              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isSavingChapter}
                onClick={() => handleSaveCurrentChapter(isAdmin ? "PUBLISHED" : "PENDING_REVIEW")}
                className="gap-1.5 text-xs font-bold h-9 shadow-xs cursor-pointer"
              >
                <Sparkles className="size-3.5" />
                {isAdmin
                  ? chStatus === "PUBLISHED"
                    ? "Update Live"
                    : "Publish Chapter"
                  : chStatus === "PUBLISHED"
                  ? "Update Live"
                  : "Submit Chapter"}
              </Button>
            </div>
          </div>

          {/* Editorial Feedback Notice (if rejected) */}
          {chStatus === "REJECTED" && currentChapter.rejection_feedback && (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-destructive space-y-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="size-4.5 shrink-0" />
                <strong className="text-xs font-bold text-destructive block">
                  Editorial Feedback for Chapter {activeChapterIndex + 1}:
                </strong>
              </div>
              <p className="text-xs text-body leading-relaxed pl-6.5">
                {currentChapter.rejection_feedback}
              </p>
            </div>
          )}

          {/* Pure Distraction-Free Prose Canvas */}
          <Panel className="p-6 sm:p-10 space-y-6 shadow-sm min-h-[600px] flex flex-col">
            {/* Chapter Title Input */}
            <div>
              <input
                type="text"
                value={chapterTitleInput}
                onChange={(e) => {
                  setChapterTitleInput(e.target.value);
                  setHasUnsavedChapterChanges(true);
                }}
                placeholder={`Chapter ${activeChapterIndex + 1}: Title…`}
                className="w-full bg-transparent font-display text-2xl sm:text-3xl font-bold text-heading placeholder:text-subtle/40 border-0 border-b border-border/60 pb-3 focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            {/* Chapter Prose Textarea */}
            <div className="flex-1 flex flex-col min-h-[440px]">
              <textarea
                value={chapterContentInput}
                onChange={(e) => {
                  setChapterContentInput(e.target.value);
                  setHasUnsavedChapterChanges(true);
                }}
                placeholder="Write the prose content for this chapter. Separate paragraphs with a blank line…"
                className="w-full flex-1 font-lato text-[1.125rem] leading-relaxed text-body placeholder:text-subtle/40 bg-transparent border-0 focus:outline-none focus:ring-0 resize-none min-h-[440px]"
              />
            </div>

            {/* Bottom Chapter Status Footer */}
            <div className="border-t border-border/70 pt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-subtle">
              <div className="flex items-center gap-3">
                <span>{activeChapterStats.words.toLocaleString()} words</span>
                <span>·</span>
                <span>~{activeChapterStats.minutes} min read</span>
                {hasUnsavedChapterChanges && (
                  <span className="text-amber-500 font-medium">● Unsaved edits</span>
                )}
              </div>

              {/* Quick Next/Prev chapter nav */}
              <div className="flex items-center gap-2">
                {activeChapterIndex > 0 && (
                  <button
                    type="button"
                    onClick={() => handleOpenChapterEditor(activeChapterIndex - 1)}
                    className="font-bold text-primary hover:underline cursor-pointer"
                  >
                    ← Previous Chapter
                  </button>
                )}
                {activeChapterIndex < chapters.length - 1 && (
                  <button
                    type="button"
                    onClick={() => handleOpenChapterEditor(activeChapterIndex + 1)}
                    className="font-bold text-primary hover:underline cursor-pointer ml-3"
                  >
                    Next Chapter →
                  </button>
                )}
              </div>
            </div>
          </Panel>
        </div>
      </AppShell>
    );
  }

  // ===========================================================================
  // VIEW 2: SERIES CHAPTER ROADMAP & MANAGEMENT (Detail View for Selected Series)
  // ===========================================================================
  if (viewMode === "hub" && (activeSeries || isCreatingNewSeries)) {
    return (
      <AppShell
        role={role}
        title={isAdmin ? "Admin Series Studio" : "Series & Chapters Management"}
        blurb={`Managing chapters and narrative sequence for "${seriesTitle || "New Series"}"`}
      >
        <div className="space-y-6">
          {/* Back to All Series Breadcrumb Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Button
              type="button"
              variant="ghostOutline"
              size="sm"
              onClick={() => {
                setViewMode("list");
                setActiveSeries(null);
                setIsCreatingNewSeries(false);
                syncUrlState("list");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="gap-2 text-xs font-bold cursor-pointer"
            >
              <ArrowLeft className="size-3.5" /> Back to All Series Portfolio
            </Button>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleAddNewChapter}
                className="gap-1.5 text-xs font-bold h-9 shadow-xs cursor-pointer"
              >
                <Plus className="size-3.5" /> Write Chapter {chapters.length + 1}
              </Button>
            </div>
          </div>

          {/* Series Overview & Metadata Card */}
          <Panel className="p-6 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-xl sm:text-2xl font-display font-bold text-heading">
                    {seriesTitle || (isCreatingNewSeries ? "New Series Setup" : "Untitled Series")}
                  </h2>
                  <Badge
                    tone={seriesStatus === "COMPLETED" ? "neutral" : "success"}
                    className="text-[0.625rem] px-2 py-0.5 font-bold"
                  >
                    {seriesStatus === "COMPLETED" ? "Completed Series" : "Ongoing Series"}
                  </Badge>
                </div>
                {seriesDek && !isEditingSeriesMeta && (
                  <p className="mt-1.5 text-sm text-subtle italic max-w-3xl leading-relaxed">
                    "{seriesDek}"
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghostOutline"
                  size="sm"
                  onClick={() => setIsEditingSeriesMeta((v) => !v)}
                  className="gap-1.5 text-xs font-bold cursor-pointer"
                >
                  <Edit3 className="size-3.5" /> {isEditingSeriesMeta ? "Cancel Edit" : "Edit Series Details"}
                </Button>

                {activeSeriesSlug && (
                  <Button
                    type="button"
                    variant={seriesStatus === "COMPLETED" ? "soft" : "ghostOutline"}
                    size="sm"
                    disabled={isChangingSeriesStatus}
                    onClick={() =>
                      handleToggleSeriesStatus(seriesStatus === "COMPLETED" ? "ONGOING" : "COMPLETED")
                    }
                    className={cn(
                      "text-xs font-bold gap-1.5 cursor-pointer",
                      seriesStatus === "COMPLETED"
                        ? "text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                        : "text-amber-600 dark:text-amber-400 border-amber-500/30"
                    )}
                  >
                    {isChangingSeriesStatus ? (
                      <RefreshCw className="size-3.5 animate-spin" />
                    ) : seriesStatus === "COMPLETED" ? (
                      <>
                        <RefreshCw className="size-3.5" /> Reopen Series
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="size-3.5" /> Mark as Completed
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>

            {/* Series Meta Edit Form */}
            {isEditingSeriesMeta ? (
              <form onSubmit={handleSaveSeriesMeta} className="space-y-4 pt-2" suppressHydrationWarning>
                {isCreatingNewSeries && (
                  <div className="rounded-2xl border border-primary/25 bg-primary-light/40 p-4 text-xs text-body flex items-start gap-3">
                    <Sparkles className="size-4 text-primary shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold text-heading text-xs">One Active Ongoing Series Rule</p>
                      <p className="text-subtle leading-relaxed">
                        Authors can maintain 1 active ongoing serial at a time so readers know which storyline is actively releasing new chapters. You can mark series as Completed and reopen them anytime.
                      </p>
                    </div>
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Series Title *"
                    hint="Mandatory · Max 60 characters"
                  >
                    <Input
                      value={seriesTitle}
                      onChange={(e) => setSeriesTitle(e.target.value)}
                      maxLength={60}
                      required
                      placeholder="e.g. Chronicles of the Emerald Peak"
                      className="h-11 font-display font-bold text-sm"
                    />
                  </Field>

                  <Field
                    label="Category / Genre"
                    hint="Select narrative category"
                  >
                    <CustomSelect
                      value={seriesCategory || (categoriesList?.[0]?.slug ?? "")}
                      onChange={(val) => setSeriesCategory(val)}
                      options={
                        categoriesList.length === 0
                          ? [{ label: "General", value: "" }]
                          : categoriesList.map((c: any) => ({
                              label: c.name,
                              value: c.slug || c.id,
                            }))
                      }
                    />

                    <div className="mt-2 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setShowAddCategoryModal((v) => !v)}
                        suppressHydrationWarning
                        className="inline-flex items-center gap-1 font-sans text-[0.75rem] font-bold text-primary hover:underline transition-colors"
                      >
                        <Plus className="size-3" /> {showAddCategoryModal ? "Close Manager" : "Add / Manage Categories"}
                      </button>
                    </div>

                    {showAddCategoryModal && (
                      <div className="mt-2.5 space-y-3 rounded-xl border border-primary/20 bg-primary-light/40 p-3">
                        <div
                          className="space-y-2"
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              e.stopPropagation();
                              handleCreateCategory(e);
                            }
                          }}
                        >
                          <p className="text-xs font-bold text-heading">New Category</p>
                          <Input
                            value={newCategoryName}
                            onChange={(e) => setNewCategoryName(e.target.value)}
                            placeholder="e.g. Mystery"
                            className="h-8 text-xs"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghostOutline"
                              size="sm"
                              onClick={() => setShowAddCategoryModal(false)}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              onClick={handleCreateCategory}
                              disabled={isCreatingCategory}
                            >
                              {isCreatingCategory ? "Saving..." : "Save"}
                            </Button>
                          </div>
                        </div>

                        {categoriesList.length > 0 && (
                          <div className="border-t border-primary/20 pt-2">
                            <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-subtle mb-1.5">
                              Existing Categories
                            </p>
                            <div className="max-h-32 overflow-y-auto divide-y divide-border/60 rounded-lg border border-border bg-surface">
                              {categoriesList.map((cat: any) => {
                                const catId = cat.id || cat.slug;
                                return (
                                  <div
                                    key={catId}
                                    className="flex items-center justify-between px-2.5 py-1.5 text-xs hover:bg-surface-alt/50 transition-colors"
                                  >
                                    <span className="font-medium text-heading truncate mr-2">{cat.name}</span>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteCategory(catId, cat.name)}
                                      className="text-subtle hover:text-destructive p-0.5 rounded transition-colors shrink-0"
                                      title={`Delete ${cat.name}`}
                                    >
                                      <Trash2 className="size-3" />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </Field>
                </div>

                <Field
                  label="Series Synopsis / Premise *"
                  hint={`Mandatory · Max 500 characters (${seriesDek.length}/500)`}
                >
                  <Textarea
                    value={seriesDek}
                    onChange={(e) => setSeriesDek(e.target.value)}
                    maxLength={500}
                    required
                    rows={3}
                    placeholder="Four monsoons, one cloth-bound account book, and a secret that threatens to tear the valley apart…"
                    className="text-sm leading-relaxed"
                  />
                </Field>

                <Field label="Tags" hint="Comma separated keywords">
                  <Input
                    value={seriesTags}
                    onChange={(e) => setSeriesTags(e.target.value)}
                    placeholder="fantasy, adventure, serialized"
                    className="h-10 text-xs"
                  />
                </Field>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                  <Button
                    type="button"
                    variant="ghostOutline"
                    size="sm"
                    onClick={() => {
                      if (isCreatingNewSeries) {
                        setViewMode("list");
                        setActiveSeries(null);
                        setIsCreatingNewSeries(false);
                        syncUrlState("list");
                      }
                      setIsEditingSeriesMeta(false);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={isSavingSeriesMeta}
                    className="gap-1.5 font-bold cursor-pointer"
                  >
                    <Save className="size-3.5" />
                    {isSavingSeriesMeta ? "Saving..." : isCreatingNewSeries ? "Create Series" : "Save Changes"}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="grid gap-4 sm:grid-cols-3 pt-1">
                <div className="rounded-2xl border border-border/70 bg-surface-alt/40 p-4 space-y-1">
                  <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-subtle">
                    Series Progress
                  </p>
                  <p className="text-base font-bold text-heading flex items-center gap-1.5">
                    <span
                      className={cn(
                        "size-2 rounded-full",
                        seriesStatus === "COMPLETED" ? "bg-amber-500" : "bg-emerald-500 animate-pulse"
                      )}
                    />
                    {seriesStatus === "COMPLETED" ? "Concluded (Finished)" : "Active (Ongoing)"}
                  </p>
                </div>

                <div className="rounded-2xl border border-border/70 bg-surface-alt/40 p-4 space-y-1">
                  <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-subtle">
                    Total Chapters & Words
                  </p>
                  <p className="text-base font-bold text-heading">
                    {chapters.length} Chapters · {totalSeriesWords.toLocaleString()} Words
                  </p>
                </div>

                <div className="rounded-2xl border border-border/70 bg-surface-alt/40 p-4 space-y-1">
                  <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-subtle">
                    Total Series Reading Time
                  </p>
                  <p className="text-base font-bold text-heading">
                    ~{totalSeriesMinutes} Minutes Read
                  </p>
                </div>
              </div>
            )}
          </Panel>

          {/* Chapter Roadmap Section */}
          <Panel className="p-6 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <h3 className="text-lg sm:text-xl font-display font-bold text-heading flex items-center gap-2">
                  <Layers className="size-5 text-primary" /> Chapter Sequence & Roadmap ({chapters.length})
                </h3>
                <p className="text-xs text-subtle mt-0.5">
                  Ordered sequentially. Reorder chapters, edit prose, and track individual review statuses.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeSeriesSlug && submittableChapters.length > 0 && (
                  <Button
                    type="button"
                    variant="soft"
                    size="sm"
                    onClick={() => setShowBulkSubmitModal(true)}
                    className="gap-1.5 text-xs font-bold border border-primary/30 cursor-pointer"
                  >
                    <Sparkles className="size-3.5" />
                    {isAdmin
                      ? `Review & Publish All (${submittableChapters.length})`
                      : `Review & Submit All (${submittableChapters.length})`}
                  </Button>
                )}

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleAddNewChapter}
                  className="gap-1.5 text-xs font-bold shadow-xs cursor-pointer"
                >
                  <Plus className="size-3.5" /> Add Chapter
                </Button>
              </div>
            </div>

            {/* Chapter Roadmap Cards */}
            {chapters.length === 0 ? (
              <div className="text-center py-12 rounded-2xl border border-dashed border-border/80 bg-surface-alt/20 space-y-3">
                <BookOpen className="size-10 text-primary/40 mx-auto" />
                <h4 className="font-display font-bold text-base text-heading">
                  No chapters added to this series yet
                </h4>
                <p className="text-xs text-subtle max-w-sm mx-auto">
                  Begin writing Chapter 1 to start serializing your narrative arc.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleAddNewChapter}
                  className="gap-1.5 font-bold mt-2 cursor-pointer"
                >
                  <Plus className="size-3.5" /> Write Chapter 1
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {chapters.map((ch: any, idx: number) => {
                  const chStatus = ch.status || "DRAFT";
                  const wordsCount = ch.word_count || calculateReadingStats(ch.content || "").words || 0;
                  const readTime = Math.max(1, Math.ceil(wordsCount / 220));

                  return (
                    <div
                      key={ch.id || idx}
                      className="group rounded-2xl border border-border bg-surface p-4 sm:p-5 transition-all hover:border-primary/50 hover:shadow-2xs space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="grid size-7 shrink-0 place-items-center rounded-xl bg-primary/10 font-mono text-xs font-bold text-primary">
                            {idx + 1}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-display font-bold text-sm sm:text-base text-heading truncate">
                                {ch.title || `Chapter ${idx + 1}`}
                              </h4>
                              <Badge
                                tone={
                                  chStatus === "PUBLISHED"
                                    ? "success"
                                    : chStatus === "PENDING_REVIEW"
                                    ? "warning"
                                    : chStatus === "REJECTED"
                                    ? "error"
                                    : "neutral"
                                }
                                className="text-[0.625rem] px-2 py-0.5 font-bold"
                              >
                                {chStatus === "PUBLISHED"
                                  ? "Published Live"
                                  : chStatus === "PENDING_REVIEW"
                                  ? "In Review"
                                  : chStatus === "REJECTED"
                                  ? "Needs Revision"
                                  : "Draft"}
                              </Badge>
                            </div>
                            <p className="text-xs text-subtle mt-0.5">
                              {wordsCount.toLocaleString()} words · ~{readTime}m read
                            </p>
                          </div>
                        </div>

                        {/* Chapter Actions */}
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => handleOpenChapterEditor(idx)}
                            className="gap-1.5 text-xs font-bold h-8 cursor-pointer"
                          >
                            <PenLine className="size-3.5" /> Edit Prose
                          </Button>

                          {/* Reorder Buttons */}
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleReorderChapter(idx, "up")}
                            className="grid size-8 place-items-center rounded-xl border border-border text-subtle hover:text-heading hover:bg-surface-hover disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            title="Move Up"
                          >
                            <ChevronUp className="size-4" />
                          </button>

                          <button
                            type="button"
                            disabled={idx === chapters.length - 1}
                            onClick={() => handleReorderChapter(idx, "down")}
                            className="grid size-8 place-items-center rounded-xl border border-border text-subtle hover:text-heading hover:bg-surface-hover disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            title="Move Down"
                          >
                            <ChevronDown className="size-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteChapter(idx)}
                            className="grid size-8 place-items-center rounded-xl border border-border text-subtle hover:text-destructive hover:bg-destructive/10 cursor-pointer transition-colors"
                            title="Delete Chapter"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Editorial Feedback Notice */}
                      {chStatus === "REJECTED" && ch.rejection_feedback && (
                        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive space-y-1">
                          <span className="font-bold block">Editorial Feedback:</span>
                          <p className="text-body leading-relaxed">{ch.rejection_feedback}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>

        {/* One-Click Series Review & Bulk Chapter Submission Modal */}
        {showBulkSubmitModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200"
            onClick={() => !isBulkSubmitting && setShowBulkSubmitModal(false)}
          >
            <div
              className="relative flex flex-col w-full max-w-2xl max-h-[85vh] rounded-3xl border border-border bg-surface shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-5 bg-surface-alt/40">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Sparkles className="size-4 text-primary shrink-0" />
                    <h3 className="font-display text-lg sm:text-xl font-bold text-heading truncate">
                      {isAdmin ? "Review & Publish All Chapters" : "Review & Submit Entire Series"}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-subtle">
                    Review all {submittableChapters.length} draft/revised {submittableChapters.length === 1 ? "chapter" : "chapters"} for{" "}
                    <strong className="text-heading">&ldquo;{seriesTitle}&rdquo;</strong> before submitting in one click.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isBulkSubmitting}
                  onClick={() => setShowBulkSubmitModal(false)}
                  aria-label="Close"
                  className="grid size-8 shrink-0 place-items-center rounded-full text-subtle hover:bg-surface-hover hover:text-heading transition-colors cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* Chapters Review Checklist */}
              <div className="flex-1 overflow-y-auto p-6 space-y-3">
                {incompleteSubmittableChapters.length > 0 && (
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2.5">
                    <AlertTriangle className="size-4 shrink-0 mt-0.5 text-amber-500" />
                    <div>
                      <strong className="block font-bold">
                        {incompleteSubmittableChapters.length} {incompleteSubmittableChapters.length === 1 ? "chapter needs" : "chapters need"} content before submitting
                      </strong>
                      <span>
                        Click &ldquo;Edit&rdquo; on any flagged chapter below to save prose (at least 20 characters), then submit all at once.
                      </span>
                    </div>
                  </div>
                )}

                {chapters.map((ch: any, idx: number) => {
                  const st = ch.status || "DRAFT";
                  const isEligible = st === "DRAFT" || st === "REJECTED";
                  const wordsCount = ch.word_count || calculateReadingStats(ch.content || "").words || 0;
                  const charsCount = (ch.content || "").replace(/<[^>]*>/g, "").trim().length;
                  const isReady = Boolean(ch.id) && (wordsCount >= 5 || charsCount >= 20);
                  const readTime = Math.max(1, Math.ceil(wordsCount / 220));

                  return (
                    <div
                      key={ch.id || idx}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs",
                        !isEligible
                          ? "border-border/50 bg-surface-alt/25 opacity-75"
                          : isReady
                          ? "border-emerald-500/30 bg-emerald-500/5"
                          : "border-amber-500/40 bg-amber-500/5"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="grid size-7 shrink-0 place-items-center rounded-xl bg-primary/10 font-mono text-xs font-bold text-primary">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-display font-bold text-sm text-heading truncate">
                              {ch.title || `Chapter ${idx + 1}`}
                            </span>
                            <Badge
                              tone={
                                st === "PUBLISHED"
                                  ? "success"
                                  : st === "PENDING_REVIEW"
                                  ? "warning"
                                  : st === "REJECTED"
                                  ? "error"
                                  : "neutral"
                              }
                              className="text-[0.625rem] px-2 py-0.5 font-bold"
                            >
                              {st === "PUBLISHED"
                                ? "Already Live"
                                : st === "PENDING_REVIEW"
                                ? "Already In Review"
                                : st === "REJECTED"
                                ? "Revised Draft"
                                : "Draft"}
                            </Badge>
                          </div>
                          <p className="text-[0.75rem] text-subtle mt-0.5">
                            {wordsCount.toLocaleString()} words · ~{readTime}m read
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!isEligible ? (
                          <span className="text-subtle font-medium">Skipped</span>
                        ) : isReady ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                            <CheckCircle2 className="size-4" /> Ready
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setShowBulkSubmitModal(false);
                              handleOpenChapterEditor(idx);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                          >
                            <PenLine className="size-3" /> Edit
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Modal Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-alt/40 px-6 py-4">
                <span className="text-xs text-subtle">
                  Total: <strong className="text-heading">{submittableChapters.length}</strong>{" "}
                  {submittableChapters.length === 1 ? "chapter" : "chapters"} will be{" "}
                  {isAdmin ? "published" : "submitted together"}.
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghostOutline"
                    size="sm"
                    disabled={isBulkSubmitting}
                    onClick={() => setShowBulkSubmitModal(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={isBulkSubmitting || incompleteSubmittableChapters.length > 0 || submittableChapters.length === 0}
                    onClick={handleBulkSubmitChapters}
                    className="gap-1.5 font-bold cursor-pointer"
                  >
                    {isBulkSubmitting ? (
                      <>
                        <RefreshCw className="size-3.5 animate-spin" />
                        <span>{isAdmin ? "Publishing..." : "Submitting..."}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-3.5" />
                        <span>
                          {isAdmin
                            ? `Publish All (${submittableChapters.length})`
                            : `Submit All Chapters (${submittableChapters.length})`}
                        </span>
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </AppShell>
    );
  }

  // ===========================================================================
  // VIEW 3: SERIES PORTFOLIO / LIST VIEW (Default Screen)
  // ===========================================================================
  return (
    <AppShell
      role={role}
      title={isAdmin ? "Admin Series Studio" : "My Series Portfolio"}
      blurb={isAdmin ? "Manage and publish serialized multi-chapter narratives as an editor." : "Longform work, told in parts. Select a series to manage chapters, or start a new narrative arc."}
    >
      <div className="space-y-6">
        {/* Top Stat Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total Series" value={String(seriesList.length)} hint="all serialized stories" />
          <StatCard label="Ongoing Series" value={String(ongoingSeriesCount)} hint="actively publishing" />
          <StatCard label="Completed Arc" value={String(completedSeriesCount)} hint="concluded stories" />
          <StatCard label="Total Chapters" value={String(totalPortfolioChapters)} hint="across all series" />
        </div>

        {/* Action Header Banner */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-sm">
          <div>
            <h2 className="text-xl sm:text-2xl font-display font-bold text-heading">
              {isAdmin ? "Editorial Series Portfolio" : "Authored Series & Books"}
            </h2>
            <p className="text-xs sm:text-sm text-subtle mt-1">
              Select any series below to write chapters, reorder episodes, or update narrative premises.
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            onClick={handleOpenNewSeriesModal}
            className="gap-2 font-bold shadow-xs cursor-pointer"
          >
            <Plus className="size-4" /> Start New Series
          </Button>
        </div>

        {/* Series Portfolio Grid */}
        {isLoadingAllSeries ? (
          <div className="py-16 text-center text-sm text-subtle animate-pulse">
            Loading serialized stories…
          </div>
        ) : seriesList.length === 0 ? (
          <Panel className="p-8 sm:p-12 text-center space-y-4">
            <div className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary mx-auto">
              <Layers className="size-7" />
            </div>
            <h3 className="font-display font-bold text-xl text-heading">
              No Serialized Stories Yet
            </h3>
            <p className="text-sm text-subtle max-w-md mx-auto leading-relaxed">
              Serialized stories allow you to write multi-part episodic narratives with sequential chapters, a Table of Contents, and chapter-by-chapter progression.
            </p>
            <Button
              type="button"
              variant="primary"
              onClick={handleOpenNewSeriesModal}
              className="gap-2 font-bold mt-2 cursor-pointer"
            >
              <Plus className="size-4" /> Start Your First Series
            </Button>
          </Panel>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {seriesList.map((s: any) => {
              const isOngoing = s.series_status === "ONGOING" || s.series_status === "ongoing";
              const chapterCount = s.chapter_count || s.chapters?.length || 0;
              const wordCount = s.word_count || 0;
              const readTime = s.estimated_reading_time || s.reading_time || Math.max(1, Math.ceil(wordCount / 220));

              return (
                <div
                  key={s.id || s.slug}
                  className="group relative flex flex-col justify-between rounded-3xl border border-border bg-surface p-6 sm:p-7 shadow-sm transition-all hover:border-primary/50 hover:shadow-md"
                >
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge
                        tone={isOngoing ? "success" : "neutral"}
                        className="font-bold text-xs gap-1.5 px-3 py-1"
                      >
                        <span
                          className={cn(
                            "size-2 rounded-full",
                            isOngoing ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                          )}
                        />
                        {isOngoing ? "Ongoing (Active)" : "Completed Series"}
                      </Badge>

                      <span className="font-sans text-xs font-bold text-subtle">
                        {s.category?.name || "General"}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-xl font-display font-bold text-heading group-hover:text-primary transition-colors">
                        {s.title || "Untitled Series"}
                      </h3>
                      <p className="mt-2 text-sm text-body line-clamp-3 leading-relaxed">
                        {s.dek || s.subtitle || "No series synopsis provided."}
                      </p>
                    </div>

                    {/* Series Stats Bar */}
                    <div className="flex flex-wrap items-center gap-4 text-xs text-subtle pt-1 border-t border-border/60">
                      <span className="font-bold text-heading flex items-center gap-1">
                        <BookOpen className="size-3.5 text-primary" /> {chapterCount} {chapterCount === 1 ? "Chapter" : "Chapters"}
                      </span>
                      <span>·</span>
                      <span>{wordCount.toLocaleString()} words</span>
                      <span>·</span>
                      <span>~{readTime}m total read</span>
                    </div>
                  </div>

                  {/* Actions Footer */}
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => selectSeries(s, "hub")}
                      className="gap-2 font-bold cursor-pointer"
                    >
                      <PenLine className="size-3.5" /> Manage & Write Chapters
                      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
                    </Button>

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="ghostOutline"
                        size="sm"
                        onClick={() => {
                          selectSeries(s, "hub");
                          setIsEditingSeriesMeta(true);
                        }}
                        className="text-xs font-bold cursor-pointer"
                      >
                        <Edit3 className="size-3.5" /> Edit Info
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Ongoing Series Conflict / Guidance Modal */}
      {showOngoingConflictModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setShowOngoingConflictModal(null)}
        >
          <div
            className="relative flex flex-col w-full max-w-lg rounded-3xl border border-amber-500/30 bg-surface shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 p-6 sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-4">
              <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                <AlertTriangle className="size-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-lg sm:text-xl font-bold text-heading">
                    Active Ongoing Series in Progress
                  </h3>
                  <Badge tone="warning" className="text-[0.6875rem]">1 Active Allowed</Badge>
                </div>
                <p className="mt-1 text-sm text-body font-medium truncate" title={showOngoingConflictModal.title}>
                  "{showOngoingConflictModal.title}"
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOngoingConflictModal(null)}
                aria-label="Close"
                className="grid size-8 place-items-center rounded-full text-subtle hover:bg-surface-hover hover:text-heading transition-colors"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Explanation box */}
            <div className="mt-5 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 text-xs text-body space-y-2">
              <p className="font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5 text-xs">
                <AlertCircle className="size-4 shrink-0" />
                Why can authors only have 1 active ongoing serial?
              </p>
              <p className="leading-relaxed text-subtle font-normal">
                Tossatale showcases active serialized stories with episodic updates. To keep serialized writing focused and ensure readers receive regular chapter drops, authors maintain <strong>one active ongoing series</strong> at a time.
              </p>
              <p className="leading-relaxed text-subtle font-normal">
                You can mark <strong>"{showOngoingConflictModal.title}"</strong> as <em>Completed</em> to start your new series immediately. You can reopen any completed series to "Ongoing" at any time.
              </p>
            </div>

            {/* Actions */}
            <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="ghostOutline"
                size="md"
                onClick={() => setShowOngoingConflictModal(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="soft"
                size="md"
                onClick={() => {
                  selectSeries(showOngoingConflictModal, "hub");
                  setShowOngoingConflictModal(null);
                }}
                className="gap-1.5 font-bold"
              >
                <BookOpen className="size-4" /> Continue Writing Current
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={isChangingSeriesStatus}
                onClick={handleCompleteCurrentAndStartNew}
                className="gap-1.5 font-bold"
              >
                <CheckCircle2 className="size-4" /> Mark as Completed & Start New
              </Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
